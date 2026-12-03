// clés de site_content modifiables dans l'admin → variables CSS
export const COLOR_KEYS = {
  color_gold: '--or',
  color_blue_accent: '--bleu-vif',
  color_blue_bg: '--bleu',
  color_blue_deep: '--abysse',
};

export function applyColorMap(map) {
  for (const [key, cssVar] of Object.entries(COLOR_KEYS)) {
    if (map[key]) document.documentElement.style.setProperty(cssVar, map[key]);
  }
}
