/**
 * Ton und Bild von Gerät zu Gerät (WebRTC, „Mesh“): jede Person ist mit jeder anderen direkt verbunden.
 * Bis 6 Personen geht das ohne eigenen Medien-Server. Der Raum-Server reicht nur die Verbindungsdaten weiter.
 * Jede Verbindung hat von Anfang an einen Ton- und einen Bild-Kanal; Mikrofon, Kamera und Bildschirm
 * werden nur ein- und ausgehängt (replaceTrack) – so muss nichts neu ausgehandelt werden.
 */

/**
 * Wege: STUN von Cloudflare findet die direkte Verbindung. Geht das nicht (Handy-Netz, strenger Router),
 * läuft Ton/Bild verschlüsselt über TURN von Cloudflare – die Zugangsdaten kommen vom Raum-Server (fetchIce).
 */
import { STUN_ONLY } from "./api";

type Signal = { desc?: RTCSessionDescriptionInit; cand?: RTCIceCandidateInit | null };

interface Link {
  pc: RTCPeerConnection;
  polite: boolean;
  making: boolean;
  ignore: boolean;
  audio?: RTCRtpSender;
  video?: RTCRtpSender;
  stream: MediaStream;
}

export class Mesh {
  private links = new Map<string, Link>();
  private audioTrack: MediaStreamTrack | null = null;
  private videoTrack: MediaStreamTrack | null = null;
  constructor(
    private me: string,
    private send: (to: string, data: Signal) => void,
    private onStream: (id: string, stream: MediaStream) => void,
    private onState: (id: string, state: string) => void = () => {},
    private ice: RTCIceServer[] = STUN_ONLY,
  ) {}

  /** gewünschte Gegenüber (alle im Raum außer mir) */
  sync(ids: string[]): void {
    for (const id of [...this.links.keys()]) if (!ids.includes(id)) this.drop(id);
    for (const id of ids) if (id !== this.me && !this.links.has(id)) this.open(id);
  }

  private open(id: string): Link {
    const pc = new RTCPeerConnection({ iceServers: this.ice });
    const link: Link = { pc, polite: this.me > id, making: false, ignore: false, stream: new MediaStream() };
    this.links.set(id, link);
    pc.onicecandidate = (e) => this.send(id, { cand: e.candidate ? e.candidate.toJSON() : null });
    pc.ontrack = (e) => {
      if (!link.stream.getTracks().includes(e.track)) link.stream.addTrack(e.track);
      this.onStream(id, link.stream);
    };
    pc.onconnectionstatechange = () => {
      this.onState(id, pc.connectionState);
      if (pc.connectionState === "failed" && !link.polite) pc.restartIce();
    };
    pc.onnegotiationneeded = async () => {
      try {
        link.making = true;
        await pc.setLocalDescription();
        if (pc.localDescription) this.send(id, { desc: pc.localDescription.toJSON() });
      } catch { /* nächster Versuch kommt von selbst */ } finally { link.making = false; }
    };
    // Der „unhöfliche“ Teil legt die beiden Kanäle an, der andere bekommt sie mit dem Angebot.
    if (!link.polite) {
      link.audio = pc.addTransceiver("audio", { direction: "sendrecv" }).sender;
      link.video = pc.addTransceiver("video", { direction: "sendrecv" }).sender;
      void this.attach(link);
    }
    this.onStream(id, link.stream);
    return link;
  }

  private async attach(link: Link): Promise<void> {
    try {
      if (link.audio && link.audio.track !== this.audioTrack) await link.audio.replaceTrack(this.audioTrack);
      if (link.video && link.video.track !== this.videoTrack) await link.video.replaceTrack(this.videoTrack);
    } catch { /* Verbindung schon zu */ }
  }

  /** Verbindungsdaten vom Server */
  async signal(from: string, data: Signal): Promise<void> {
    const link = this.links.get(from) ?? this.open(from);
    const pc = link.pc;
    try {
      if (data.desc) {
        const collision = data.desc.type === "offer" && (link.making || pc.signalingState !== "stable");
        link.ignore = !link.polite && collision;
        if (link.ignore) return;
        await pc.setRemoteDescription(data.desc);
        if (data.desc.type === "offer") {
          // höflicher Teil: Kanäle aus dem Angebot übernehmen und eigene Spuren einhängen
          const tr = pc.getTransceivers();
          const a = tr.find((t) => t.receiver.track.kind === "audio");
          const v = tr.find((t) => t.receiver.track.kind === "video");
          if (a) { a.direction = "sendrecv"; link.audio = a.sender; }
          if (v) { v.direction = "sendrecv"; link.video = v.sender; }
          await this.attach(link);
          await pc.setLocalDescription();
          if (pc.localDescription) this.send(from, { desc: pc.localDescription.toJSON() });
        }
      } else if (data.cand !== undefined) {
        try { await pc.addIceCandidate(data.cand ?? undefined); } catch (e) { if (!link.ignore) throw e; }
      }
    } catch { /* fehlerhafte Daten ignorieren */ }
  }

  /** neue Zugangsdaten für den Umweg (TURN) – für bestehende und künftige Verbindungen */
  setIce(list: RTCIceServer[]): void {
    this.ice = list;
    for (const l of this.links.values()) { try { l.pc.setConfiguration({ ...l.pc.getConfiguration(), iceServers: list }); } catch { /* ältere Browser */ } }
  }

  /** eigenes Mikrofon / eigenes Bild (Kamera oder Bildschirm) einhängen – null = aus */
  async setAudio(t: MediaStreamTrack | null): Promise<void> { this.audioTrack = t; await Promise.all([...this.links.values()].map((l) => this.attach(l))); }
  async setVideo(t: MediaStreamTrack | null): Promise<void> { this.videoTrack = t; await Promise.all([...this.links.values()].map((l) => this.attach(l))); }

  drop(id: string): void {
    const l = this.links.get(id);
    if (!l) return;
    try { l.pc.close(); } catch { /* egal */ }
    this.links.delete(id);
  }
  close(): void { for (const id of [...this.links.keys()]) this.drop(id); }
  state(id: string): string { return this.links.get(id)?.pc.connectionState ?? "new"; }
}

/** Lautstärke eines Tons (0…1) für den grünen „spricht gerade“-Rand */
export class Pegel {
  private ctx: AudioContext | null = null;
  private nodes = new Map<string, { an: AnalyserNode; src: MediaStreamAudioSourceNode; track: MediaStreamTrack }>();
  private buf = new Uint8Array(256);
  level(id: string, stream: MediaStream | null): number {
    const track = stream?.getAudioTracks()[0];
    if (!track || track.readyState !== "live") return 0;
    try {
      this.ctx ??= new AudioContext();
      let n = this.nodes.get(id);
      if (!n || n.track !== track) {
        n?.src.disconnect();
        const src = this.ctx.createMediaStreamSource(new MediaStream([track]));
        const an = this.ctx.createAnalyser();
        an.fftSize = 512;
        src.connect(an);
        n = { an, src, track };
        this.nodes.set(id, n);
      }
      n.an.getByteTimeDomainData(this.buf);
      let sum = 0;
      for (const v of this.buf) { const x = (v - 128) / 128; sum += x * x; }
      return Math.sqrt(sum / this.buf.length);
    } catch { return 0; }
  }
  forget(id: string): void { this.nodes.get(id)?.src.disconnect(); this.nodes.delete(id); }
}
