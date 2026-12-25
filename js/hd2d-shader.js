// Zero-dependency WebGL2 HD-2D post-processor:
// - Crisp pixel sampling on scene buffer
// - Multi-tap smooth emissive bloom
// - Tilt-shift bokeh depth-of-field (top & bottom bands)
// - Biome color grading, vignette, Stage 4 heat shimmer, Focus Slow-Mo pulse
// - Automatic Canvas 2D fallback if WebGL2 is unavailable.

const VERT_SRC = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  vUv.y = 1.0 - vUv.y;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uScene;
uniform sampler2D uEmissive;
uniform vec2 uTexel;
uniform float uTime;
uniform float uTiltShift;
uniform float uBloomStrength;
uniform float uHeatShimmer;
uniform float uFocusPulse;
uniform vec3 uGradeTint;

vec3 sampleCrisp(sampler2D tex, vec2 uv) {
  vec2 texSize = 1.0 / uTexel;
  vec2 p = uv * texSize;
  vec2 f = fract(p - 0.5);
  vec2 w = smoothstep(0.32, 0.68, f);
  vec2 snapped = (floor(p - 0.5) + 0.5 + w) * uTexel;
  return texture(tex, clamp(snapped, uTexel * 0.5, 1.0 - uTexel * 0.5)).rgb;
}

void main() {
  vec2 uv = vUv;

  // Stage 4 volcanic heat shimmer along upper band
  if (uHeatShimmer > 0.0001) {
    float wave = sin(uv.y * 55.0 - uTime * 7.5) * cos(uv.x * 28.0 + uTime * 2.2);
    uv.x += wave * uHeatShimmer * smoothstep(0.15, 0.85, 1.0 - uv.y);
  }

  // Tilt-shift depth-of-field factor (sharp focal center band, soft outer top & bottom edges)
  float distFromFocus = abs(uv.y - 0.52);
  float dof = uTiltShift * smoothstep(0.28, 0.50, distFromFocus);

  vec3 base = sampleCrisp(uScene, uv);
  if (dof > 0.01) {
    vec3 blur = vec3(0.0);
    float r = dof * 3.0;
    blur += texture(uScene, uv + vec2(-r, -r) * uTexel).rgb * 0.125;
    blur += texture(uScene, uv + vec2(0.0, -r) * uTexel).rgb * 0.125;
    blur += texture(uScene, uv + vec2(r, -r) * uTexel).rgb * 0.125;
    blur += texture(uScene, uv + vec2(-r, 0.0) * uTexel).rgb * 0.125;
    blur += texture(uScene, uv + vec2(r, 0.0) * uTexel).rgb * 0.125;
    blur += texture(uScene, uv + vec2(-r, r) * uTexel).rgb * 0.125;
    blur += texture(uScene, uv + vec2(0.0, r) * uTexel).rgb * 0.125;
    blur += texture(uScene, uv + vec2(r, r) * uTexel).rgb * 0.125;
    base = mix(base, blur, clamp(dof * 0.78, 0.0, 0.78));
  }

  // Multi-tap additive emissive bloom (inner tight + outer soft halo, tuned for 960x540)
  vec3 bloom = texture(uEmissive, uv).rgb * 0.36;
  vec2 b1 = uTexel * 3.8;
  vec2 b2 = uTexel * 9.0;
  bloom += (
    texture(uEmissive, uv + vec2(b1.x, 0.0)).rgb +
    texture(uEmissive, uv - vec2(b1.x, 0.0)).rgb +
    texture(uEmissive, uv + vec2(0.0, b1.y)).rgb +
    texture(uEmissive, uv - vec2(0.0, b1.y)).rgb
  ) * 0.16;
  bloom += (
    texture(uEmissive, uv + vec2(b2.x, b2.y)).rgb +
    texture(uEmissive, uv + vec2(-b2.x, b2.y)).rgb +
    texture(uEmissive, uv + vec2(b2.x, -b2.y)).rgb +
    texture(uEmissive, uv + vec2(-b2.x, -b2.y)).rgb
  ) * 0.095;

  // Focus Slow-Mo radial chromatic pulse during Perfect Dodge
  if (uFocusPulse > 0.01) {
    vec2 dir = (uv - 0.5) * uFocusPulse * 0.014;
    float rCh = texture(uScene, uv + dir).r;
    float bCh = texture(uScene, uv - dir).b;
    base = mix(base, vec3(rCh, base.g, bCh) + vec3(0.06, 0.10, 0.18) * uFocusPulse, 0.55);
  }

  vec3 color = base + bloom * uBloomStrength;
  color *= uGradeTint;

  // Subtle warm-highlight / cool-shadow split toning
  float lum = dot(color, vec3(0.299, 0.587, 0.114));
  color += mix(vec3(-0.018, -0.008, 0.026), vec3(0.026, 0.014, -0.012), smoothstep(0.18, 0.82, lum));

  // ACES Filmic Tone Mapping (preserves vivid gold/emerald/cyan saturation & rich darks)
  vec3 x = max(vec3(0.0), color * 0.96);
  color = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);

  vec2 vig = (uv - 0.5) * vec2(1.12, 1.30);
  float v = 1.0 - smoothstep(0.46, 0.98, length(vig));
  color *= mix(0.68, 1.0, v);

  outColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}`;

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`Shader compile error: ${info}`);
  }
  return sh;
}

export class HD2DPostProcessor {
  constructor(displayCanvas, sceneCanvas, emissiveCanvas) {
    this.display = displayCanvas;
    this.scene = sceneCanvas;
    this.emissive = emissiveCanvas;
    this.mode = "2d";
    this.gl = null;
    this.ctx2d = null;

    try {
      const gl = displayCanvas.getContext("webgl2", { antialias: false, alpha: false, premultipliedAlpha: false });
      if (gl) {
        this._initGL(gl);
        this.gl = gl;
        this.mode = "webgl2";
        return;
      }
    } catch {
      this.gl = null;
    }

    this.ctx2d = displayCanvas.getContext("2d");
    this.mode = "2d";
  }

  _initGL(gl) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(`Program link error: ${gl.getProgramInfoLog(prog)}`);
    }
    this.prog = prog;

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    this.texScene = this._createTexture(gl);
    this.texEmissive = this._createTexture(gl);

    this.u = {
      uScene: gl.getUniformLocation(prog, "uScene"),
      uEmissive: gl.getUniformLocation(prog, "uEmissive"),
      uTexel: gl.getUniformLocation(prog, "uTexel"),
      uTime: gl.getUniformLocation(prog, "uTime"),
      uTiltShift: gl.getUniformLocation(prog, "uTiltShift"),
      uBloomStrength: gl.getUniformLocation(prog, "uBloomStrength"),
      uHeatShimmer: gl.getUniformLocation(prog, "uHeatShimmer"),
      uFocusPulse: gl.getUniformLocation(prog, "uFocusPulse"),
      uGradeTint: gl.getUniformLocation(prog, "uGradeTint"),
    };
  }

  _createTexture(gl) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  }

  present({ time = 0, tiltShift = true, bloomStrength = 0.72, heatShimmer = 0, focusPulse = 0, gradeTint = [1, 1, 1] } = {}) {
    if (this.mode === "webgl2" && this.gl) {
      const gl = this.gl;
      gl.viewport(0, 0, this.display.width, this.display.height);
      gl.useProgram(this.prog);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.texScene);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.scene);
      gl.uniform1i(this.u.uScene, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.texEmissive);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.emissive);
      gl.uniform1i(this.u.uEmissive, 1);

      gl.uniform2f(this.u.uTexel, 1 / this.scene.width, 1 / this.scene.height);
      gl.uniform1f(this.u.uTime, time);
      gl.uniform1f(this.u.uTiltShift, tiltShift ? 1.0 : 0.0);
      gl.uniform1f(this.u.uBloomStrength, bloomStrength);
      gl.uniform1f(this.u.uHeatShimmer, heatShimmer);
      gl.uniform1f(this.u.uFocusPulse, focusPulse);
      gl.uniform3f(this.u.uGradeTint, gradeTint[0], gradeTint[1], gradeTint[2]);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return;
    }

    // Canvas 2D fallback (clean additive emissive bloom)
    const ctx = this.ctx2d;
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, this.display.width, this.display.height);
    ctx.drawImage(this.scene, 0, 0, this.display.width, this.display.height);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = Math.min(0.85, bloomStrength * 0.72);
    ctx.drawImage(this.emissive, 0, 0, this.display.width, this.display.height);
    ctx.restore();
  }
}
