export function detectSoftwareWebGL(existingGl?: WebGL2RenderingContext | WebGLRenderingContext | null): boolean {
  let ownedGl: WebGLRenderingContext | WebGL2RenderingContext | null = null;
  try {
    const gl =
      existingGl ??
      (() => {
        const probe = document.createElement('canvas');
        ownedGl = probe.getContext('webgl2') || probe.getContext('webgl');
        return ownedGl;
      })();
    if (!gl) return false;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const info = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '')
      : String(gl.getParameter(gl.RENDERER) ?? '');
    const isSw = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(info);
    if (ownedGl) ownedGl.getExtension('WEBGL_lose_context')?.loseContext();
    return isSw;
  } catch {
    return false;
  }
}
