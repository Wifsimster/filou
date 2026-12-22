/**
 * Porte d'entrée unique vers TSL, le langage de shaders de Three.js.
 *
 * Les types officiels suivent chaque opération (vec2 + float = vec2…) et
 * rendent illisible le moindre calcul un peu long. Ici, un nœud est un nœud :
 * une erreur de type y est de toute façon signalée à la compilation du shader.
 */

import * as brut from 'three/tsl';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ShaderNodeObject = any;
type Fabrique = (...args: ShaderNodeObject[]) => ShaderNodeObject;

const tsl = brut as unknown as Record<string, ShaderNodeObject>;

export const {
  Fn,
  If,
  Loop,
  abs,
  atan,
  attribute,
  cameraPosition,
  cameraProjectionMatrix,
  cameraViewMatrix,
  clamp,
  color,
  cos,
  cross,
  dot,
  exp2,
  float,
  floor,
  fract,
  getViewPosition,
  hash,
  instanceIndex,
  length,
  log2,
  luminance,
  max,
  min,
  mix,
  mod,
  modelWorldMatrix,
  mrt,
  normalLocal,
  normalView,
  normalWorld,
  normalize,
  output,
  packNormalToRGB,
  pass,
  positionGeometry,
  positionLocal,
  positionWorld,
  pow,
  renderOutput,
  saturate,
  screenSize,
  screenUV,
  sin,
  smoothstep,
  step,
  texture,
  time,
  transformNormalToView,
  uniform,
  uniformArray,
  unpackRGBToNormal,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
  vertexColor,
} = tsl as Record<string, Fabrique & ShaderNodeObject>;
