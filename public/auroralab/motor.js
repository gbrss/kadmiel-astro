// El motor de AuroraLab (C++ compilado a WebAssembly) dentro del hilo de audio del navegador.
// Código: https://github.com/gbrss/AuroraLab/tree/main/engine · GPL-3.0
class AuroraLab extends AudioWorkletProcessor {
  constructor(o) {
    super();
    const mod = new WebAssembly.Module(o.processorOptions.wasm);
    const nada = {};
    for (const i of WebAssembly.Module.imports(mod)) (nada[i.module] ??= {})[i.name] = () => 0;
    this.m = new WebAssembly.Instance(mod, nada).exports;
    this.m._initialize();
    this.m.preparar(sampleRate);
    this.n = 0;
    this.port.onmessage = ({ data: [que, a, b, c] }) => {
      if (que === 'patron') {
        new Float32Array(this.m.memory.buffer, this.m.bufferNotas(), 1024).set(a);
        this.m.patron(1, a.length / 4);
      } else if (que === 'patronDe') {
        new Float32Array(this.m.memory.buffer, this.m.bufferNotasDe(), 1280).set(c);
        this.m.patronDe(a, b, c.length / 5);
      } else if (que === 'letra') {
        // Aquí no existe TextEncoder: el texto llega y se va en bytes.
        new Uint8Array(this.m.memory.buffer, this.m.bufferTexto(), 4096).set(b);
        const n = this.m.letra(a, b.length);
        this.port.postMessage({ silabas: new Uint8Array(this.m.memory.buffer, this.m.bufferTexto(), n).slice() });
      } else this.m[que](a, b, c);
    };
  }
  process(_, [sal]) {
    const n = sal[0].length;
    const p = this.m.render(n);
    const d = new Float32Array(this.m.memory.buffer, p, n * 2);
    for (let i = 0; i < n; i++) { sal[0][i] = d[2 * i]; if (sal[1]) sal[1][i] = d[2 * i + 1]; }
    if (++this.n % 6 === 0) {
      const o = this.m.onda(900);
      this.port.postMessage({ pos: this.m.posicion(), nivel: this.m.nivel(), onda: new Float32Array(this.m.memory.buffer, o, 900).slice() });
    }
    return true;
  }
}
registerProcessor('auroralab', AuroraLab);
