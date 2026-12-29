import { audioRows } from './audio-controls.js';
import { ROLES, CAMP, NIGHT_ORDER, CONFIGS } from './data.js';
import {
  h,
  el,
  span,
  txt,
  icon,
  group,
  btn,
  control,
  rule,
  marker,
  field,
  num,
  chips,
  seatLabel,
  face,
  panelTitle,
  badge,
  taskLabel,
  heroName,
} from './ui.js';
import { lineup } from './foyer.js';

const split = (name, desc) => el('rule-item', txt('h3', name), txt('p', desc));
export function guide(ui) {
  const tab = ui.book || 'game';
  return [
    panelTitle('玩法手册'),
    chips(
      [
        ['game', '如何获胜'],
        ['flow', '任务流程'],
        ['night', '夜间口令'],
        ['deck', '配牌表'],
      ],
      tab,
      'book'
    ),
    tab === 'game'
      ? el(
          'paper-block',
          el(
            'side-story guard',
            marker('success'),
            el('', txt('h3', '健康守护阵营'), txt('p', '完成三次任务，并让疾控专家躲过最终指认。'))
          ),
          el(
            'side-story threat',
            marker('failure'),
            el(
              '',
              txt('h3', '健康威胁阵营'),
              txt('p', '破坏三次任务，或由高危行为者在最终指认中认出疾控专家。')
            )
          ),
          split(
            '先看牌，再推理',
            '你的身份决定能看到的线索。留意谁在组队、谁参加过出现失败票的任务。没有失败票也不代表全队都是守护者。'
          ),
          split(
            '怎样开局',
            '单人练习由电脑补齐席位。围桌时按座号依次传递设备，或由不参与推理的主持人操作。联机选项仅供预览，不会连接服务器。'
          ),
          btn('roles', '查看角色图鉴', 'cards', 'av-dark wide')
        )
      : tab === 'flow'
        ? el(
            'paper-block',
            split(
              '01　组队',
              '首任队长随机产生，主持人可在首次提案前改任。队长组织发言，再按任务章上的人数选人，可以选自己。每次否决或任务结束后，队长顺时针轮换。'
            ),
            split(
              '02　全体表决',
              '每人投一次同意或反对。超过一半同意才通过，平票也算否决。连续两次被否决，下一支小队不再表决，直接执行任务。'
            ),
            split(
              '03　匿名出牌',
              '小队成员每人出一张任务牌。守护者只能投成功，威胁者也可以投失败。结算只记失败票数，不显示出牌人。'
            ),
            split(
              '04　判断任务结果',
              '第四轮要有至少两张失败票才算失败，其余轮次只要一张。失败三次立即结束。成功三次后，高危行为者指认一人，命中疾控专家则威胁方胜，否则守护方胜。'
            ),
            split(
              '怎样看记录',
              '点任务章或右上的卷轴，按轮次看表决总数，按座位比对出队名单。单人练习时还可在这里给玩家作私人标记。'
            )
          )
        : tab === 'night'
          ? el(
              'paper-block',
              NIGHT_ORDER.map((q, i) => split(num(i + 1) + '　' + q.title, q.text)),
              txt('p', '每步结束请所有人重新闭眼、握拳，再念下一条口令。无论配牌如何，都保留四步。')
            )
          : el(
              'rules-deck',
              Object.values(CONFIGS)
                .sort((a, b) => a.playerCount - b.playerCount)
                .map((c) =>
                  el(
                    'deck-line',
                    el(
                      'heading-row',
                      txt('h3', c.label),
                      span('sub', '每轮 ' + c.questSizes.join(' / ') + ' 人')
                    ),
                    lineup(c)
                  )
                )
            ),
  ];
}

export function gallery(ui) {
  const role = ROLES[ui.role] || ROLES.epidemicExpert;
  return [
    panelTitle('角色图鉴'),
    el(
      'gallery',
      el('gallery-art', face(role), btn('zoom', '放大卡牌', 'full', 'av-quiet')),
      el(
        'gallery-copy',
        el('heading-row', txt('h3', role.name), badge(role.camp, CAMP[role.camp].short)),
        txt('p', role.ability),
        el(
          'deck-index',
          Object.values(ROLES).map((r) =>
            control(
              'selectRole:' + r.id,
              'entry-role ' + r.camp + (r === role ? ' selected' : ''),
              { 'aria-pressed': String(r === role) },
              face(r),
              span('index-text', r.name)
            )
          )
        )
      )
    ),
  ];
}

export function privateRole(viewer, action, label) {
  const role = ROLES[viewer.role],
    clue = viewer.knowledge,
    names = clue.people?.filter((x) => x.seat !== viewer.seat);
  return [
    el('privacy-top', icon('lock'), '仅 ' + seatLabel(viewer.seat) + ' 查看'),
    el(
      'your-card',
      face(role),
      el(
        'your-info',
        badge(role.camp, CAMP[role.camp].label),
        txt('h2', role.name),
        txt('p', role.ability),
        el(
          'intel',
          txt('h3', names?.length ? '你的线索' : '本局提示'),
          txt(
            'p',
            names?.length
              ? clue.text
              : viewer.role === 'rumorSpreader'
                ? '不用参与威胁阵营互认。小队出牌时，你可以选择任务成功或失败。'
                : '先记下每支队伍的名单，再结合任务结果判断。你只能投任务成功。'
          ),
          !!names?.length &&
            el(
              'people',
              names.map((x) => span('ally', seatLabel(x.seat) + ' ' + x.name))
            )
        )
      )
    ),
    btn(action, label, 'hide', 'av-solid wide'),
    el('quiet-caption', '切到其他窗口会自动盖牌'),
  ];
}

export function blindVote(ui, viewer) {
  const v = ui.v,
    mission = v.phase === 'mission',
    who = viewer.seat;
  const fixed = mission && viewer.camp === 'guard';
  const ticket = (id, name, ic, disabled = false) =>
    control(
      'pickVote:' + id,
      'ticket' + (ui.vote === id ? ' selected' : ''),
      { disabled, 'aria-pressed': String(ui.vote === id) },
      icon(ic),
      span('', name)
    );
  return [
    el('privacy-top', icon('lock'), seatLabel(who) + ' · ' + v.players[who].name),
    txt('h2', mission ? '选择任务牌' : '是否同意这支队伍？'),
    el('vote-people', group(v.team) + '　·　' + taskLabel(v.missionIndex)),
    el(
      'tickets',
      ticket('yes', mission ? '任务成功' : '同意', mission ? 'shield' : 'check'),
      ticket('no', mission ? '任务失败' : '反对', mission ? 'moon' : 'close', fixed)
    ),
    txt(
      'p',
      mission
        ? fixed
          ? '按照你的身份，本次只能提交成功牌。'
          : '你可以选择任意一张任务牌。'
        : '需要至少 ' + (Math.floor(v.playerCount / 2) + 1) + ' 票同意才能通过。'
    ),
    el(
      'actions',
      btn('cover', '盖住', 'hide', 'av-quiet'),
      btn('castVote', '确认封票', 'lock', 'av-solid', { disabled: !ui.vote })
    ),
  ];
}

export function seatChoice(ui, which, forbidden = -1) {
  const accusation = which === 'accuse',
    role = accusation ? '最终指认' : '任命首任队长';
  return [
    panelTitle(role, accusation ? '选择你认为是疾控专家的玩家。确认后立即结算。' : '仅本局首次提案前可用。'),
    el(
      'pick-grid',
      ui.v.players.map((p) =>
        control(
          'pickPerson:' + p.seat,
          'av-person' + (ui.chosen === p.seat ? ' selected' : ''),
          { disabled: p.seat === forbidden, 'aria-pressed': String(ui.chosen === p.seat) },
          span('seat-no', num(p.seat + 1)),
          span('person-name', p.name)
        )
      )
    ),
    btn(
      accusation ? 'makeAccusation' : 'appoint',
      ui.chosen === null ? '请选择一位玩家' : (accusation ? '指认 ' : '任命 ') + seatLabel(ui.chosen),
      'check',
      'av-solid wide',
      { disabled: ui.chosen === null }
    ),
  ];
}
export function reveal(players, one = null) {
  return el(
    'shown-roles',
    players.map((p, i) =>
      el(
        'shown-player ' + p.camp + (p.seat === one ? ' self' : ''),
        face(ROLES[p.role]),
        el(
          'shown-text',
          span('sub', num(i + 1) + '　' + heroName(p.name)),
          txt('strong', ROLES[p.role].name)
        ),
        badge(p.camp, CAMP[p.camp].short)
      )
    )
  );
}
function attendance(ui, privateMarks = false) {
  const v = ui.v;
  const rounds = Array.from({ length: 5 }, (_, i) => {
    const m = v.history[i];
    const now = !m && i === v.missionIndex && (v.phase === 'vote' || v.phase === 'mission');
    return {
      title: taskLabel(i),
      team: m?.team || (now ? v.team : []),
      tag: m ? (m.success ? '成功' : '失败') : now ? (v.phase === 'vote' ? '提案' : '出牌') : '',
      state: m ? (m.success ? 'guard' : 'threat') : now ? 'pending' : 'future',
    };
  });
  const me = v.viewer?.seat;
  const players = v.players.map(({ seat, name }) => {
    const flag = (privateMarks && ui.marks[seat]) || 0;
    const label = [num(seat + 1), name].join('　');
    const text = ['待定', '信任', '留意'][flag];
    return h(
      'tr',
      { class: seat === me ? 'own-row' : '' },
      h(
        'th',
        { scope: 'row', title: label },
        privateMarks && seat !== me
          ? control(
              'mark:' + seat,
              'name-mark mark-' + flag,
              { 'aria-label': label + '，' + text + '，点击切换标记' },
              span('num-v', num(seat + 1)),
              span('short-name', name),
              span('mark-label', text)
            )
          : el('roster-name', span('num-v', num(seat + 1)), span('short-name', name))
      ),
      rounds.map((r) =>
        h(
          'td',
          { class: r.state, 'aria-label': r.title + (r.team.includes(seat) ? '入队' : '未入队') },
          r.team.includes(seat) ? span('team-dot', icon('check')) : span('absent', '·')
        )
      )
    );
  });
  return el(
    'seat-matrix',
    h(
      'table',
      { 'aria-label': '逐轮出队名单' },
      h(
        'thead',
        null,
        h(
          'tr',
          null,
          h('th', { scope: 'col' }, '玩家'),
          rounds.map((r) =>
            h('th', { scope: 'col', class: r.state }, span('', r.title), span('round-outcome', r.tag || '—'))
          )
        )
      ),
      h('tbody', null, players)
    ),
    txt(
      'p',
      privateMarks
        ? '点昵称切换待定、信任或留意。标记只在本机本局可见，刷新即清空。'
        : '勾选表示参加该轮任务或进入当前提案。结果属于整支队伍，个人票面始终保密。'
    )
  );
}
export function notes(ui) {
  return [
    panelTitle('个人标记', '只供你推理，不会发给同桌玩家。'),
    attendance(ui, true),
    btn('cover', '收起标记', 'hide', 'av-solid wide'),
  ];
}
export function log(ui, finish = false) {
  const v = ui.v;
  const rounds = Array.from({ length: v.missionIndex + 1 }, (_, i) => {
    const m = v.history[i],
      proposals = v.proposals.filter((t) => t.index === i);
    return el(
      'journal-round',
      el(
        'heading-row',
        txt('h3', taskLabel(i)),
        m
          ? badge(
              m.success ? 'guard' : 'threat',
              (m.success ? '成功' : '失败') + ' · ' + m.failCount + ' 张失败票'
            )
          : span('sub', '进行中')
      ),
      proposals.map((t) =>
        el(
          'journal-vote',
          span('sub', seatLabel(t.leader) + ' 队长'),
          span('', '小队 ' + group(t.team)),
          span(
            t.passed ? 'pass' : 'reject',
            t.forced ? '直接通过' : t.approve + ' 同意 · ' + t.reject + ' 反对'
          )
        )
      ),
      !m &&
        (v.phase === 'vote'
          ? el(
              'journal-vote',
              span('sub', '表决中'),
              span('', '小队 ' + group(v.team)),
              span('sub', '已投 ' + v.voteFlags.filter((x) => x.hasVoted).length)
            )
          : !proposals.length && txt('p', '等待组队'))
    );
  });
  return [
    panelTitle(finish ? '本局复盘' : '行动记录', v.successes + ' 次成功　·　' + v.fails + ' 次失败'),
    finish &&
      el(
        'final-banner ' + v.winner,
        marker(v.winner === 'guard' ? 'success' : 'failure'),
        el('', txt('h3', CAMP[v.winner].short + '阵营获胜'), txt('p', v.winReason))
      ),
    finish && reveal(v.reveal, v.viewer?.seat),
    !finish &&
      chips(
        [
          ['round', '按轮次'],
          ['seat', '按座位'],
        ],
        ui.recordTab,
        'record'
      ),
    !finish && ui.recordTab === 'seat' ? attendance(ui) : el('journey', rounds),
    !finish && v.phase === 'over' && txt('p', v.winReason),
    finish
      ? el('actions', btn('exit', '返回大厅', 'home', 'av-dark'),
          ui.mode !== 'online' || ui.net.current.host === ui.net.current.seat
            ? btn('again', '再来一局', 'reset') : btn('close', '等待房主再开', 'back', 'av-dark'))
      : el(
          'actions',
          !finish &&
            ui.recordTab === 'seat' &&
            ui.mode !== 'shared' &&
            v.phase !== 'over' &&
            btn('notes', '个人标记', 'feather'),
          btn('close', '返回牌桌', 'back', 'av-dark')
        ),
  ];
}
export function settings(ui) {
  const s = ui.settings;
  const toggle = (act, name, enabled) =>
    control(
      'option:' + act,
      'toggle-line',
      { role: 'switch', 'aria-checked': String(enabled) },
      span('', name),
      span('toggle-pill')
    );
  return [
    panelTitle('游戏设置'),
    el(
      'settings-list',
      ...audioRows(s),
      rule('画面质量'),
      chips(
        [
          ['auto', '自动'],
          ['high', '精细'],
          ['low', '省电'],
        ],
        s.quality,
        'quality'
      ),
      toggle('reduce', '减少动画', s.reduce),
      ui.v &&
        document.fullscreenEnabled &&
        btn(
          'fullscreen',
          document.fullscreenElement ? '退出全屏' : '进入全屏',
          document.fullscreenElement ? 'shrink' : 'full',
          'av-dark wide'
        ),
      ui.mode === 'shared' && ui.v && btn('project', '打开公共投屏', 'cast', 'av-dark wide'),
      ui.v && btn('exit', '离开牌桌', 'back', 'av-quiet wide')
    ),
  ];
}
export function pinEntry(ui) {
  const rematch = ui.v.phase === 'over';
  return [
    panelTitle(rematch ? '主持人重新发牌' : '主持人手册', '请先将屏幕转向自己。'),
    h(
      'form',
      { 'data-form': 'unlock' },
      field('unlock', '主持口令', '', 4, {
        type: 'password',
        placeholder: '输入发牌时的四位口令',
        inputmode: 'numeric',
      }),
      btn('unlock', rematch ? '发牌并查看新身份' : '查看本局身份', 'lock', 'av-solid wide', {
        type: 'submit',
      })
    ),
  ];
}
export function confirmPanel(title, desc, act, label) {
  return [
    panelTitle(title),
    txt('p', desc),
    el('actions', btn('close', '取消', null, 'av-dark'), btn(act, label, 'check')),
  ];
}
