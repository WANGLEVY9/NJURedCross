// 南大红会《艾瓦隆行动》说明书正反面、八张角色牌与任务牌。
export const ROLES = {
  epidemicExpert: {
    id: 'epidemicExpert',
    name: '疾控专家',
    alias: '梅林',
    camp: 'guard',
    short: '专家',
    ability: '能够看出除未检测感染者外的所有威胁者，但必须隐藏自己。',
    hint: '知晓风险是防护的第一步；定期检测，早期干预可阻断传播。',
    color: '#b3263a',
  },
  redCrossLead: {
    id: 'redCrossLead',
    name: '红会负责人',
    alias: '派西维尔',
    camp: 'guard',
    short: '负责人',
    ability: '知晓疾控和伪疾控专家的人选，但无法分辨；需要在推理中分辨与保护。',
    hint: '分辨真伪需要观察验证；筛选信息，选择伙伴与可靠的信息源。',
    color: '#b3263a',
  },
  volunteer: {
    id: 'volunteer',
    name: '防艾志愿者',
    alias: '忠臣',
    camp: 'guard',
    short: '志愿者',
    ability: '只知道自己的身份；需要跟随红会负责人，让任务成功。',
    hint: '每一次支持都算数；善意包容，团结对抗健康风险与威胁。',
    color: '#b3263a',
  },
  fakeExpert: {
    id: 'fakeExpert',
    name: '伪疾控专家',
    alias: '莫甘娜',
    camp: 'threat',
    short: '伪专家',
    ability: '可伪装成疾控专家，干扰红会负责人的判断。',
    hint: '错误的信息可能伪装成真相；警惕谣言，健康问题不容忽视。',
    color: '#3c6e78',
  },
  highRisk: {
    id: 'highRisk',
    name: '高危行为者',
    alias: '刺客',
    camp: 'threat',
    short: '高危者',
    ability: '在完成三次关艾守护任务后，可指认疾控专家；指认成功则威胁阵营获胜。',
    hint: '每一次风险接触都是选择点；主动检测，事前预防和事后阻断都是盾牌。',
    color: '#3c6e78',
  },
  protectionMissing: {
    id: 'protectionMissing',
    name: '防护缺失者',
    alias: '爪牙',
    camp: 'threat',
    short: '缺失者',
    ability: '可知道同阵营的成员，能被疾控专家看到；需要让任务失败。',
    hint: '安全措施是抵御风险的基本屏障；正确使用安全套并定期检测。',
    color: '#3c6e78',
  },
  rumorSpreader: {
    id: 'rumorSpreader',
    name: '谣言传播者',
    alias: '奥伯伦',
    camp: 'threat',
    short: '谣言者',
    ability: '与队友互不相认，但能被疾控专家看见；负责干扰任务进程。',
    hint: '偏见比疾病本身伤害更深；不信谣不传谣，牢记核实信息来源。',
    color: '#3c6e78',
  },
  undetectedInfected: {
    id: 'undetectedInfected',
    name: '未检测感染者',
    alias: '莫德雷德',
    camp: 'threat',
    short: '未检测者',
    ability: '因未接受检测，无法被疾控专家识别。',
    hint: '消除检测恐惧；早发现早治疗，"U=U" 是坚实的科学结论。',
    color: '#3c6e78',
  },
};

export const CAMP = {
  guard: { label: '健康守护阵营', short: '守护', color: '#b3263a' },
  threat: { label: '健康威胁阵营', short: '威胁', color: '#3c6e78' },
};

/** 说明书配置表逐行录入；9 人有两种官方配牌。 */
export const CONFIGS = {
  5: {
    key: '5',
    playerCount: 5,
    label: '5 人局',
    variant: 'standard',
    guard: ['epidemicExpert', 'redCrossLead', 'volunteer'],
    threat: ['fakeExpert', 'highRisk'],
    questSizes: [2, 3, 2, 3, 3],
    failThreshold: [1, 1, 1, 2, 1],
  },
  6: {
    key: '6',
    playerCount: 6,
    label: '6 人局',
    variant: 'standard',
    guard: ['epidemicExpert', 'redCrossLead', 'volunteer', 'volunteer'],
    threat: ['fakeExpert', 'highRisk'],
    questSizes: [2, 3, 4, 3, 4],
    failThreshold: [1, 1, 1, 2, 1],
  },
  7: {
    key: '7',
    playerCount: 7,
    label: '7 人局',
    variant: 'standard',
    guard: ['epidemicExpert', 'redCrossLead', 'volunteer', 'volunteer'],
    threat: ['fakeExpert', 'highRisk', 'protectionMissing'],
    questSizes: [2, 3, 4, 4, 4],
    failThreshold: [1, 1, 1, 2, 1],
  },
  8: {
    key: '8',
    playerCount: 8,
    label: '8 人局',
    variant: 'standard',
    guard: ['epidemicExpert', 'redCrossLead', 'volunteer', 'volunteer', 'volunteer'],
    threat: ['fakeExpert', 'highRisk', 'protectionMissing'],
    questSizes: [3, 4, 4, 5, 5],
    failThreshold: [1, 1, 1, 2, 1],
  },
  '9-rumor': {
    key: '9-rumor',
    playerCount: 9,
    label: '9 人局 · 谣言版',
    variant: 'rumor',
    guard: ['epidemicExpert', 'redCrossLead', 'volunteer', 'volunteer', 'volunteer'],
    threat: ['fakeExpert', 'highRisk', 'rumorSpreader', 'undetectedInfected'],
    questSizes: [3, 4, 4, 5, 5],
    failThreshold: [1, 1, 1, 2, 1],
  },
  '9-hidden': {
    key: '9-hidden',
    playerCount: 9,
    label: '9 人局 · 隐匿版',
    variant: 'hidden',
    guard: ['epidemicExpert', 'redCrossLead', 'volunteer', 'volunteer', 'volunteer', 'volunteer'],
    threat: ['fakeExpert', 'highRisk', 'undetectedInfected'],
    questSizes: [3, 4, 4, 5, 5],
    failThreshold: [1, 1, 1, 2, 1],
  },
  10: {
    key: '10',
    playerCount: 10,
    label: '10 人局',
    variant: 'standard',
    guard: ['epidemicExpert', 'redCrossLead', 'volunteer', 'volunteer', 'volunteer', 'volunteer'],
    threat: ['fakeExpert', 'highRisk', 'rumorSpreader', 'undetectedInfected'],
    questSizes: [3, 4, 4, 5, 5],
    failThreshold: [1, 1, 1, 2, 1],
  },
};

export function configFor(playerCount, variant = 'standard') {
  const n = Number(playerCount);
  if (n === 9) return CONFIGS[variant === 'hidden' ? '9-hidden' : '9-rumor'];
  return CONFIGS[String(n)] || CONFIGS['8'];
}

export const NIGHT_ORDER = [
  {
    id: 'evilKnow',
    title: '威胁阵营互认',
    text: '天黑请闭眼，所有成员伸出右手握拳。除谣言传播者外的健康威胁阵营成员伸出右手大拇指，睁眼互认。',
  },
  {
    id: 'merlinSee',
    title: '疾控专家辨威胁',
    text: '除未检测感染者外的健康威胁阵营成员伸出右手大拇指，请疾控专家睁眼确认。',
  },
  {
    id: 'percivalSee',
    title: '红会负责人辨双人',
    text: '请疾控专家与伪疾控专家伸出右手大拇指，请红会负责人睁眼确认。',
  },
  {
    id: 'wake',
    title: '天亮',
    text: '请所有成员整理表情，主持人倒数 3、2、1，天亮了。',
  },
];

export const PHASE_LABEL = {
  night: '闭眼环节',
  team: '队长组队',
  vote: '组队表决',
  mission: '任务执行',
  assassination: '最终指认',
  over: '终局',
};
