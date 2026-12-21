/**
 * Sprechen im Raum: Der Ton geht direkt von Gerät zu Gerät (WebRTC, immer verschlüsselt).
 * Der Raum-Server reicht nur die – ebenfalls verschlüsselten – Verbindungsdaten weiter.
 * Damit sich Geräte hinter einem Router finden, fragt der Browser den STUN-Dienst von Cloudflare
 * nach der eigenen öffentlichen Adresse (kein Ton, keine Inhalte).
 */
import type { LiveSession } from "./session";

export const ICE: RTCIceServer[] = [{ urls: "stun:stun.cloudflare.com:3478" }];
type Sig = { k: "on" | "here" | "off" } | { k: "sdp"; d: RTCSessionDescriptionInit } | { k: "ice"; d: RTCIceCandidateInit };

export class Voice {
  on = false;
  muted = false;
  stream: MediaStream | null = null;
  readonly pcs = new Map<string, RTCPeerConnection>();
  readonly audios = new Map<string, HTMLAudioElement>();
  /** wer gerade spricht (Sprechen eingeschaltet hat) */
  readonly talking = new Set<string>();
  onUi: () => void = () => {};
  private queue: Promise<void> = Promise.resolve();
  constructor(private s: LiveSession) {
    s.rtcHandler = (from, d) => { this.queue = this.queue.then(() => this.signal(from, d as Sig)).catch(() => {}); };
  }
  async start(): Promise<void> {
    if (this.on) return;
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
    this.on = true; this.muted = false;
    for (const p of this.s.peers) if (p.id !== this.s.you) void this.s.client.rtc(p.id, { k: "on" });
    this.onUi();
  }
  stop(): void {
    if (!this.on) return;
    for (const p of this.s.peers) if (p.id !== this.s.you) void this.s.client.rtc(p.id, { k: "off" });
    for (const id of [...this.pcs.keys()]) this.drop(id);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null; this.on = false;
    this.onUi();
  }
  mute(m: boolean): void {
    this.muted = m;
    this.stream?.getAudioTracks().forEach((t) => (t.enabled = !m));
    this.onUi();
  }
  /** Teilnehmerliste geändert: Verbindungen zu Gegangenen schließen */
  peersChanged(): void {
    const ids = new Set(this.s.peers.map((p) => p.id));
    for (const id of [...this.pcs.keys()]) if (!ids.has(id)) this.drop(id);
    for (const id of [...this.talking]) if (!ids.has(id)) this.talking.delete(id);
    this.onUi();
  }
  /** Spielregeln geändert: Verbindungen zu allen schließen, die nicht mehr sprechen dürfen */
  dropWhere(gone: (peerId: string) => boolean): void {
    for (const id of [...this.pcs.keys(), ...this.talking]) if (gone(id)) this.drop(id);
    this.onUi();
  }
  private drop(id: string): void {
    this.pcs.get(id)?.close(); this.pcs.delete(id);
    const a = this.audios.get(id); if (a) { a.srcObject = null; a.remove(); this.audios.delete(id); }
    this.talking.delete(id);
  }
  private pc(id: string): RTCPeerConnection {
    let pc = this.pcs.get(id);
    if (pc) return pc;
    pc = new RTCPeerConnection({ iceServers: ICE });
    this.pcs.set(id, pc);
    for (const t of this.stream?.getTracks() ?? []) pc.addTrack(t, this.stream!);
    pc.onicecandidate = (e) => { if (e.candidate) void this.s.client.rtc(id, { k: "ice", d: e.candidate.toJSON() }); };
    pc.ontrack = (e) => {
      let a = this.audios.get(id);
      if (!a) { a = document.createElement("audio"); a.autoplay = true; a.dataset.peer = id; a.className = "live-audio"; document.body.append(a); this.audios.set(id, a); }
      a.srcObject = e.streams[0] ?? new MediaStream([e.track]);
      void a.play().catch(() => {});
    };
    pc.onconnectionstatechange = () => { if (pc!.connectionState === "failed") this.drop(id); this.onUi(); };
    return pc;
  }
  private async signal(from: string, m: Sig): Promise<void> {
    if (m.k === "on" || m.k === "here") {
      this.talking.add(from);
      if (this.on) {
        if (m.k === "on") void this.s.client.rtc(from, { k: "here" });
        // nur einer von beiden fängt an (der mit der kleineren Kennung)
        if (this.s.you < from && !this.pcs.has(from)) {
          const pc = this.pc(from);
          await pc.setLocalDescription(await pc.createOffer());
          void this.s.client.rtc(from, { k: "sdp", d: pc.localDescription!.toJSON() });
        }
      }
      this.onUi(); return;
    }
    if (m.k === "off") { this.drop(from); this.onUi(); return; }
    if (!this.on) return;
    const pc = this.pc(from);
    if (m.k === "sdp") {
      await pc.setRemoteDescription(m.d);
      if (m.d.type === "offer") { await pc.setLocalDescription(await pc.createAnswer()); void this.s.client.rtc(from, { k: "sdp", d: pc.localDescription!.toJSON() }); }
    } else if (m.k === "ice") {
      try { await pc.addIceCandidate(m.d); } catch { /* zu früh/alt */ }
    }
  }
}
