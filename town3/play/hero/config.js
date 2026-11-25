// 主人公の GLB（親が Higgsfield で作って /home/claude/shared/gen3/ に置く物を、ここへ写して使う）。
// glb が null の間は、仮の主人公（立体の人形）を使う。読み込みに失敗した時も人形のまま（エラーにしない）。
// clips：manifest.json のクリップの名前（待つ・歩く・走る・跳ぶ）。walkSpeed/runSpeed は足が滑らない速さ（m/s、無ければ足の骨から測る）。
export const HERO3D = {
  // use：GLB を使うか。hero3d.glb（17:13 版）は骨と体が 90° ずれていて歩くと脚が崩れるので、直った版が来るまで false（人形）。dev.html?hero=hero3d.glb で試せる
  use: false,
  glb: 'hero3d.glb', // 親：Tripo H3.1 → Meshy の骨入れ（Walk 4.2秒・Idle 4.0秒、その場で足踏み）→ meshopt＋WebP。331KB
  clips: { idle: 'Idle', walk: 'Walk', run: null, jump: null }, // 走る・跳ぶのクリップは無い（走る＝Walk を速く、跳ぶ＝手続き的に）
  forward: '+z',
  targetHeight: 1.7,
  meshopt: true,
  decoder: '../../vendor/three@0.185.1/addons/libs/meshopt_decoder.module.js', // A と合わせる vendor の置き場（Worker・blob を消した版）
};
