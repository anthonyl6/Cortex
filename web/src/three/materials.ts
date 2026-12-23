import * as THREE from 'three'

/** Cortex point cloud: per-region highlight, twinkle, sparks and a training wave. */
export function makeCortexMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uHover: { value: -1 },
      uSelected: { value: -1 },
      uActivity: { value: 0 },
      uPixelRatio: { value: 1 },
      uColor: { value: new THREE.Color('#58aade') },
      uHotColor: { value: new THREE.Color('#dff9ff') },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uHover;
      uniform float uSelected;
      uniform float uActivity;
      uniform float uPixelRatio;
      attribute float aRegion;
      attribute float aSeed;
      varying float vAlpha;
      varying float vHot;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float isH = 1.0 - step(0.5, abs(aRegion - uHover));
        float isS = 1.0 - step(0.5, abs(aRegion - uSelected));
        float tw = 0.6 + 0.4 * sin(uTime * 1.5 + aSeed * 40.0);
        float wave = pow(0.5 + 0.5 * sin(position.z * 7.0 - uTime * 5.0 + position.y * 3.0), 12.0) * uActivity;
        float spark = step(0.988, fract(aSeed * 91.7 + uTime * (0.12 + 0.5 * uActivity))) * (0.5 + uActivity);
        float dim = uSelected > -0.5 ? mix(0.3, 1.0, isS) : 1.0;
        vHot = clamp(isS * 0.75 + isH * 0.6 + wave + spark, 0.0, 1.0);
        vAlpha = (0.68 * tw + 0.32 * vHot) * dim;
        gl_PointSize = (2.6 + 2.6 * vHot) * uPixelRatio * (3.2 / -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uHotColor;
      varying float vAlpha;
      varying float vHot;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float a = smoothstep(0.5, 0.05, d);
        gl_FragColor = vec4(mix(uColor, uHotColor, vHot), a * vAlpha);
      }
    `,
  })
}

/** Simple soft round dots with a constant colour (signal pulses). */
export function makeDotMaterial(color: string, size: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uSize: { value: size },
      uOpacity: { value: 1 },
      uPixelRatio: { value: 1 },
    },
    vertexShader: /* glsl */ `
      uniform float uSize;
      uniform float uPixelRatio;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = uSize * uPixelRatio * (3.2 / -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        gl_FragColor = vec4(uColor, smoothstep(0.5, 0.0, d) * uOpacity);
      }
    `,
  })
}
