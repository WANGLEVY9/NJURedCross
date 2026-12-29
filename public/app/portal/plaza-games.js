/** Same native destinations for the community shelf and the command palette.
 * These are static links. Never import the games or fire up rooms in the hub. */
export const PLAZA_GAMES = [
  {
    id: 'uno', title: '南小红 UNO', subtitle: '校园牌桌', kind: '趣味出牌',
    seats: '2–4 人', modes: ['solo', 'online'], href: '/games/uno-campus',
    summary: '跟着红格格掷骰开局，抢先打完手里的牌。',
    tips: [
      '选人机练习，或创建好友房邀请同学。随机新局可以调整人数、难度和房规。',
      '按颜色、数字或符号接牌。按桌面提示喊 UNO，电脑端也可以按 U 键。',
      '反转、跳过和变色可以改变局势。罚摸能否叠加、加四能否质疑，以开局时选定的房规为准。',
    ],
    note: '好友房由服务端判定出牌，其他人的手牌不会公开。房间在服务器重启后清空。',
    keywords: ['uno', '乌诺', '南小红uno', '校园牌桌', '卡牌', '好友房'],
  },
  {
    id: 'boai', title: '博爱之城', subtitle: '三献行动', kind: '城市协作',
    seats: '3–7 人', modes: ['table', 'online'], href: '/games/boai',
    summary: '掷出双骰，和伙伴一起走过微缩金陵。',
    tips: [
      '用一台设备轮流操作，或加入同一个联机房间。选好人数，从博爱之家出发。',
      '沿 36 格棋盘行动，点开地标查看费用、志愿服务情况和同格伙伴。',
      '遇到事件牌一起做决定，合作完成献血、捐献造血干细胞和人体器官捐献相关的任务。',
    ],
    note: '同屏模式适合线下活动。联机房间为临时房间，服务器重启后清空。',
    keywords: ['博爱', '三献', '金陵', '棋盘', '地图', '合作', 'boai'],
  },
  {
    id: 'mahjong', title: '南小红麻将', subtitle: '胡言乱语', kind: '双模式麻将',
    seats: '4 人', modes: ['solo', 'online'], href: '/games/mahjong',
    summary: '一桌两种玩法，试试推倒胡或血战到底。',
    tips: [
      '可以先和电脑练习，也可以邀请三位同学开四人房。开局前先选择玩法。',
      '推倒胡使用 136 张牌，含字牌，可以吃、碰、杠、和。',
      '四川血战到底使用 108 张数牌。开局定缺，不能吃牌。一家和牌后，其余玩家继续对局。',
    ],
    note: '牌桌采用简化规则，计分方式以局内说明为准。',
    keywords: ['麻将', '推倒胡', '血战到底', '胡言乱语', 'mahjong'],
  },
  {
    id: 'avalon', title: '艾瓦隆行动', subtitle: '守护与推理', kind: '身份推理',
    seats: '5–10 人', modes: ['solo', 'table', 'online'], href: '/games/avalon',
    summary: '隐藏身份，组队表决，在任务中辨认同伴。',
    tips: [
      '选单人练习，或组织 5 至 10 人围桌。好友联机时，创建房间后分享邀请链接或六位房间码。',
      '队长提名队员，全员表决。队伍获准后，成员秘密提交任务牌。',
      '任务结果决定阵营胜负。守护阵营领先时，刺客仍可能通过最终指认翻盘。',
    ],
    note: '投屏只展示公共局面。联机时各自在自己的设备上看牌。掉线后请从原标签页重连。',
    keywords: ['艾瓦隆', '阿瓦隆', '推理', '防艾', '投屏', '好友房', 'avalon'],
  },
  {
    id: 'climate', title: '气候哨兵', subtitle: '韧性社区', kind: '气候推理',
    seats: '5–13 人', modes: ['table', 'online'], href: '/games/climate',
    summary: '观察天气、讨论线索，一起守护社区。',
    tips: [
      '5 至 13 名玩家外，另需 1 名协调员。同屏时由协调员主持，也可选「好友联机」分设备玩。',
      '联机时由协调员创建房间。玩家通过邀请链接或六位房间码加入，在自己的设备上查看身份。',
      '跟随昼夜流程讨论、提名和封票。协调员只向大家投屏公共信息，夜间行动请私下沟通。',
    ],
    note: '联机房间为临时房间。掉线后请用原标签页重连，协调员席位保留给原主持人。',
    keywords: ['气候哨兵', '韧性社区', '天气', '气候', '协调员', '推理', '气候变化', 'climate'],
  },
];

export const GAME_MODES = [
  ['all', '全部'], ['solo', '单人练习'], ['table', '同屏聚会'], ['online', '好友联机'],
];

export const GAME_SCENES = {
  uno: ['campus', 'gege'], boai: ['city', 'volunteers'],
  mahjong: ['pavilion', 'tiles'], avalon: ['window', 'knight'],
  climate: ['storm', 'observer'],
};

export function gamesForMode(mode) {
  return PLAZA_GAMES.filter(game => mode === 'all' || game.modes.includes(mode));
}
