import { h, el, span, control } from './ui.js';

export function audioRows(settings) {
  const row = (name, field, option, id, enabled) =>
    el(
      'volume-line mix-level',
      h('label', { for: id }, name),
      h('input', {
        id,
        type: 'range',
        min: 0,
        max: 100,
        step: 1,
        value: settings[field],
        'aria-label': field === 'volume' ? name : name + '音量',
        'data-field': field,
      }),
      h('output', { class: 'level-num', for: id }, settings[field] + '%'),
      control(
        'option:' + option,
        'toggle-line mix-toggle',
        {
          role: 'switch',
          'aria-label': field === 'volume' ? '开启声音' : name,
          'aria-checked': String(enabled),
        },
        span('toggle-pill')
      )
    );
  return [
    row('总音量', 'volume', 'sound', 'av-level', !settings.mute),
    row('背景音乐', 'musicLevel', 'music', 'av-music-level', settings.music),
    row('游戏音效', 'effectsLevel', 'effects', 'av-effects-level', settings.effects),
  ];
}
