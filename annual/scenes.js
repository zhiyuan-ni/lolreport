// Section numbers come from the chapter builders. Some modes skip entire sections.
const storyScenes = [
  { key: 'dawn', icon: 'peak', light: '#ffd893' },
  { key: 'summit', icon: 'flag', light: '#ffac72' },
  { key: 'prism', icon: 'hex', light: '#c6a9ff' },
  { key: 'current', icon: 'spark', light: '#6cf1ec' },
  { key: 'stars', icon: 'roster', light: '#a1cdff' },
  { key: 'laurel', icon: 'crown', light: '#ffd376' },
  { key: 'compass', icon: 'star', light: '#ffd3a4' },
];

function sectionMark(section, withName = true) {
  const name = withName ? sections()[section][0] : '';
  return `<span class="scene-mark">${glyph(medalPaths[storyScenes[section].icon])}${name}</span>`;
}

function sectionLinks(slides, current) {
  const names = sections();
  const buttons = distinct(slides.map((s) => s.section)).map((section) => {
    const [name] = names[section];
    const index = slides.findIndex((s) => s.section === section);
    const scene = storyScenes[section];
    return `<button data-section-link="${section}" data-jump="${index}" style="--light:${scene.light}"
      title="${name}" aria-label="${name}" ${current === section ? 'aria-current="true"' : ''}>
      ${glyph(medalPaths[scene.icon])}</button>`;
  });
  return `<div class="section-links" role="group" aria-label="${t('篇章跳转', 'Jump to section')}">${buttons.join('')}</div>`;
}

function sceneBackdrop({ key }, slide) {
  // Use only illustration layers here. Text and interactive content stay in the spread.
  return `<div class="story-scene" aria-hidden="true">
    <div class="artwork"></div>
    <div class="scene-atmosphere">
      <div class="scene-glow"></div>
      <svg class="scene-plate" viewBox="0 0 1000 1000" fill="none">
        <use href="#scene-${key}"/>
      </svg>
      <div class="scene-dust"></div>
    </div>
    ${slide ? chapterAtmosphere(slide) : ''}
    ${modeScenery()}
    <div class="scene-shade"></div>
    <svg class="scene-edge" viewBox="0 0 1600 260" preserveAspectRatio="none" fill="none">
      <use href="#edge-${key}"/>
    </svg>
  </div>`;
}

document.addEventListener('visibilitychange', () => {
  story.toggleAttribute('data-sleep', document.hidden);
});
