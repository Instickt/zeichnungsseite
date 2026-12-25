/** Pläne für die Betriebs-App: gepackt und in Teilen, weil ein Eintrag dort höchstens 500 KB haben darf */
const PART = 440_000;
/** Plan packen und in Stücke teilen, die in einen Eintrag passen */
export async function pack(s: string): Promise<string[]> {
  const u = new Uint8Array(await new Response(new Blob([s]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
  let b = ""; for (let i = 0; i < u.length; i += 8192) b += String.fromCharCode(...u.subarray(i, i + 8192));
  const t = btoa(b), out: string[] = []; for (let i = 0; i < t.length; i += PART) out.push(t.slice(i, i + PART));
  return out;
}
export async function unpack(parts: string[]): Promise<string> {
  const u = Uint8Array.from(atob(parts.join("")), (c) => c.charCodeAt(0));
  return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
}
