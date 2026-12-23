/**
 * Chrome on Linux with an NVIDIA card can draw through the OpenGL driver. With multisampling on, that path now and then
 * keeps the depth of the frame before, and then floors and walls are missing for one frame (about 2 of 100 frames,
 * measured with an RTX 3080 Ti; never without multisampling, and never with Vulkan).
 */
export function hasDepthFlicker(rendererName: string): boolean {
  return /ANGLE \(NVIDIA.*OpenGL/i.test(rendererName);
}

/** Drawing without a graphics card. Shadows would take most of the time there. */
export function isSoftwareRenderer(rendererName: string): boolean {
  return /swiftshader|llvmpipe|software|basic render/i.test(rendererName);
}

/** Name of the graphics driver path, read from a small context that is freed again. */
export function readRendererName(): string {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return '';
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}

/** Multisampling where it works. Elsewhere more pixels make the edges smooth. */
export function chooseEdges(rendererName: string, devicePixelRatio: number): { antialias: boolean; pixelRatio: number } {
  const ratio = devicePixelRatio || 1;
  // The processor draws every pixel itself: fewer pixels, no extra samples.
  if (isSoftwareRenderer(rendererName)) return { antialias: false, pixelRatio: Math.min(ratio, 1) * 0.6 };
  return hasDepthFlicker(rendererName)
    ? { antialias: false, pixelRatio: Math.min(ratio * 1.5, 2) }
    : { antialias: true, pixelRatio: Math.min(ratio, 1.5) };
}
