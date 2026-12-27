import { ROLES, CAMP, configFor } from './data.js';
import {
  h,
  el,
  span,
  txt,
  pic,
  glyph,
  btn,
  control,
  field,
  rule,
  pill,
  num,
  chips,
  panelTitle,
} from './ui.js';

export function utilities(ui) {
  const { settings: s } = ui;
  return el(
    'av-tools',
    glyph('mute', s.mute ? 'muted' : 'sound', s.mute ? '开启声音' : '静音'),
    document.fullscreenEnabled &&
      glyph(
        'fullscreen',
        document.fullscreenElement ? 'shrink' : 'full',
        document.fullscreenElement ? '退出全屏' : '全屏'
      ),
    glyph('settings', 'gear', '设置')
  );
}
export function countSelect(n, variant, change = 'size', ver = 'version', min = 5) {
  return el(
    'size-picker',
    el(
      'size-list',
      [5, 6, 7, 8, 9, 10].map((i) =>
        pill(change, i, String(i), n === i, { disabled: i < min, 'aria-label': i + ' 人' })
      )
    ),
    n === 9 &&
      chips(
        [
          ['rumor', '谣言版 · 4 名威胁者'],
          ['hidden', '隐匿版 · 3 名威胁者'],
        ],
        variant,
        ver
      )
  );
}
export function lineup(cfg) {
  const line = (camp) => {
    const ids = cfg[camp];
    return el(
      'camp-row',
      span('side ' + camp, CAMP[camp].short + ' ' + ids.length),
      el(
        'cast-roles',
        [...new Set(ids)].map((id) => {
          const count = ids.filter((k) => k === id).length;
          return control(
            'role:' + id,
            'cast-link',
            {},
            ROLES[id].name,
            count > 1 && span('times', '×' + count)
          );
        })
      )
    );
  };
  return el('formation', line('guard'), line('threat'));
}
export function pathTrack(cfg) {
  return el(
    'config-track',
    span('sub', '每轮人数'),
    el(
      'config-stops',
      cfg.questSizes.map((v, i) => span(i === 3 ? 'double' : '', String(v)))
    ),
    span('small', '第四轮需两张失败票')
  );
}
export function setup(ui) {
  const f = ui.form,
    cfg = configFor(f.n, f.variant);
  const lan = ui.mode === 'online',
    practice = ui.mode === 'solo',
    joining = lan && f.action === 'join';
  const variant = cfg.variant;
  const live = lan && ui.net;
  const display = practice ? '单人练习' : live ? '好友联机' : lan ? '联机预览' : '围桌开局';
  const subtitle = practice
    ? '你坐在 1 号位，其他玩家由电脑扮演。'
    : lan
      ? live ? '每人使用自己的设备。发牌后仅本人可查看身份与线索。' : '本次仅预览房间设置，不会创建或加入房间。'
      : '大家围坐一桌，共用一台设备。';
  const nick = field('name', '昵称', f.name, 16, { placeholder: '输入你的昵称', 'aria-label': '昵称' });
  const roleList = [...new Set([...cfg.guard, ...cfg.threat])];
  return el(
    'preparation',
    el('prep-toolbar', btn('home', '返回大厅', 'back', 'av-quiet'), utilities(ui)),
    el(
      'prep-grid',
      el('prep-left', pic('hero.webp', 'display-knight'), rule('艾瓦隆 · 行动')),
      el(
        'glass prep-box',
        el('prep-heading', txt('h1', display), btn('guide', '玩法手册', 'book', 'av-quiet')),
        txt('p', subtitle),
        live && ui.net.saved && el('av-resume',
          btn('reconnect', '重连房间 ' + ui.net.saved, 'link', 'av-solid'),
          btn('forgetRoom', '放弃旧座位', 'close', 'av-quiet')),
        h(
          'form',
          { class: 'prep-body', 'data-form': 'prepare' },
          lan &&
            chips(
              [
                ['create', '创建房间'],
                ['join', '加入房间'],
              ],
              f.action,
              'onlineTab'
            ),
          lan &&
            el(
              'login-fields',
              nick,
              joining &&
                field('roomId', '房间码', f.roomId, live ? 6 : 4, {
                  placeholder: live ? '六位房间码' : '四位房间码',
                  autocapitalize: 'characters',
                  class: 'code-entry',
                })
            ),
          !joining &&
            el(
              'count-area',
              el('heading-row', txt('h3', '玩家人数'), span('sub', cfg.label)),
              countSelect(f.n, variant)
            ),
          !joining && el('config-summary', lineup(cfg), pathTrack(cfg)),
          practice &&
            h(
              'label',
              { class: 'choose-role' },
              span('field-label', '我的身份'),
              h(
                'select',
                { 'data-field': 'identity', 'aria-label': '我的身份' },
                h('option', { value: 'auto', selected: f.identity === 'auto' }, '随机发牌'),
                roleList.map((id) =>
                  h(
                    'option',
                    { value: id, selected: id === f.identity },
                    CAMP[ROLES[id].camp].short + ' · ' + ROLES[id].name
                  )
                )
              )
            ),
          practice && txt('p', '可以指定自己的身份，也可以随机抽牌。'),
          !lan &&
            !practice &&
            el(
              'host-preference',
              el('heading-row', txt('h3', '发牌方式'), btn('names', '编辑座位', 'feather', 'av-quiet')),
              chips(
                [
                  ['pass', '轮流看牌'],
                  ['host', '主持人操作'],
                ],
                f.method,
                'handover'
              ),
              f.method === 'pass'
                ? txt('p', '看完自己的牌，盖好后再交给下一位。')
                : el(
                    'host-code',
                    field('pin', '主持口令', f.pin, 4, {
                      type: 'password',
                      inputmode: 'numeric',
                      placeholder: '自定四位数字',
                    }),
                    txt('p', '仅限不参赛的主持人。凭口令查看全员身份并代记选票。')
                  )
            ),
          btn(
            'begin',
            live ? (joining ? '加入好友房' : '创建好友房') : lan ? '确认并返回大厅' : practice ? '开始练习' : '发牌并开始',
            'arrow',
            'av-solid wide',
            { type: 'submit' }
          )
        )
      )
    )
  );
}
export function nameEditor(ui) {
  return [
    panelTitle('编辑座位', '按顺时针顺序填写，留空使用默认座号。'),
    h(
      'form',
      { 'data-form': 'names' },
      el(
        'name-grid',
        ui.form.names
          .slice(0, ui.form.n)
          .map((x, i) => field('nick-' + i, num(i + 1), x, 16, { placeholder: '玩家 ' + (i + 1) }))
      ),
      btn('saveNames', '保存座位', 'check', 'av-solid wide', { type: 'submit' })
    ),
  ];
}
