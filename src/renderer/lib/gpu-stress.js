/**
 * Teste da placa de vídeo: um shader pesado em WebGL2, desenhado várias vezes por quadro, mantém a GPU ocupada
 * enquanto a telemetria acompanha temperatura e uso. A cada segundo guarda quantos desenhos a GPU completou; se o
 * número cai com o tempo, ela reduziu o clock (temperatura ou energia).
 */

export const DURATION_S = 60;
/** Os primeiros segundos ficam de fora da comparação: o clock ainda está subindo. */
const WARMUP_S = 5;
const WINDOW_S = 10;
/** Queda de desempenho entre o começo e o fim que vira aviso. */
export const DROP_CAUTION = 0.15;

/** Tempo de GPU por quadro: perto de 16 ms a GPU fica quase sempre ocupada e a tela ainda responde (60 Hz). */
const TARGET_MS = { low: 12, high: 15 };
const MAX_DRAWS = 4000;

/** Próximo número de desenhos por quadro, para o quadro levar entre 12 e 15 ms. */
export function nextDrawCount(draws, frameMs) {
  if (frameMs < TARGET_MS.low) return Math.min(MAX_DRAWS, Math.ceil(draws * 1.25));
  if (frameMs > TARGET_MS.high) return Math.max(1, Math.floor(draws * 0.8));
  return draws;
}

const average = (values) => {
  const nums = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
};

/**
 * Veredito a partir dos pontos por segundo ({ t, score, gpuTemp, gpuLoad }).
 * @param {{ points: object[], limitC?: number, contextLost?: boolean }} run
 */
export function analyzeGpuRun({ points, limitC, contextLost = false }) {
  const start = points.filter((p) => p.t >= WARMUP_S && p.t < WARMUP_S + WINDOW_S).map((p) => p.score);
  const lastT = points.length ? points[points.length - 1].t : 0;
  const end = points.filter((p) => p.t > lastT - WINDOW_S).map((p) => p.score);
  const startScore = average(start);
  const endScore = average(end);
  const drop =
    startScore && endScore !== null && lastT >= WARMUP_S + 2 * WINDOW_S ? (startScore - endScore) / startScore : null;

  const temps = points.map((p) => p.gpuTemp).filter((v) => typeof v === 'number');
  const maxTemp = temps.length ? Math.max(...temps) : null;
  const avgLoad = average(points.map((p) => p.gpuLoad));
  const score = average(points.filter((p) => p.t >= WARMUP_S).map((p) => p.score));

  let level = 'ok';
  let message;
  if (contextLost) {
    level = 'critical';
    message =
      'A placa de vídeo parou de responder durante o teste e o driver reiniciou. Isso indica instabilidade: ' +
      'overclock, driver ou fonte de energia.';
  } else if (maxTemp !== null && typeof limitC === 'number' && maxTemp >= limitC) {
    level = 'critical';
    message = `A GPU chegou a ${Math.round(maxTemp)} °C, acima do limite de alerta (${limitC} °C). Confira a ventilação e a pasta térmica.`;
  } else if (drop !== null && drop >= DROP_CAUTION) {
    level = 'caution';
    message = `O desempenho caiu ${Math.round(drop * 100)}% do começo ao fim: a placa reduziu o clock, por temperatura ou energia.`;
  } else {
    message =
      maxTemp !== null
        ? `Estável: desempenho constante e temperatura máxima de ${Math.round(maxTemp)} °C.`
        : 'Estável: desempenho constante. Sem leitura de temperatura da GPU (abra o app como administrador).';
  }
  return { level, message, score, drop, maxTemp, avgLoad, durationS: lastT };
}

const VERTEX = `#version 300 es
in vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }`;

// Fractal com custo constante por pixel (sem break): a GPU faz o mesmo trabalho em todo desenho
const FRAGMENT = `#version 300 es
precision highp float;
uniform float u_time;
uniform vec2 u_res;
out vec4 color;
void main() {
  vec2 uv = (gl_FragCoord.xy * 2.0 - u_res) / u_res.y;
  vec2 z = uv * 1.3;
  vec2 c = vec2(sin(u_time * 0.3) * 0.7, cos(u_time * 0.37) * 0.3);
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 96; i++) {
    z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c;
    float d = dot(z, z);
    z /= max(1.0, d * 0.02);
    acc += 0.5 + 0.5 * cos(vec3(0.0, 2.0, 4.0) + float(i) * 0.1 + d * 0.01);
  }
  color = vec4(acc / 96.0, 1.0);
}`;

/**
 * Prepara o WebGL2 no canvas. Devolve null se o navegador não oferece WebGL2.
 * `draw(n, time)` desenha n vezes e espera a GPU terminar (lê 1 pixel), devolvendo o tempo em ms.
 */
export function createGpuStress(canvas) {
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
  });
  if (!gl) return null;

  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'shader');
    return shader;
  };
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'program');
  gl.useProgram(program);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const pos = gl.getAttribLocation(program, 'a_pos');
  gl.enableVertexAttribArray(pos);
  gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);

  const uTime = gl.getUniformLocation(program, 'u_time');
  const uRes = gl.getUniformLocation(program, 'u_res');
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.uniform2f(uRes, canvas.width, canvas.height);
  const pixel = new Uint8Array(4);

  return {
    draw(count, time) {
      const started = performance.now();
      for (let i = 0; i < count; i++) {
        gl.uniform1f(uTime, time + i * 0.0005);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return performance.now() - started;
    },
    isContextLost: () => gl.isContextLost(),
    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
