/* ==========================================================================
   博爱之城 · 三献行动 —— 单一事实源
   数据来自校红会《博爱之城·三献行动》的 14 张实体卡牌图片。
   注意：题库与事件卡 OCR 后有少量低置信项，已在各条 notes 中标注。
   ========================================================================== */

export const RULES = {
  "players": "3-7人（其中主持一位）",
  "initialLove": 5,
  "winLove": 30,
  "winShare": 0.5,
  "facilityCosts": {
    "无偿献血": 1,
    "造血干细胞捐献": 2,
    "遗体与器官捐献": 2
  },
  "facilityCounts": {
    "无偿献血": 13,
    "造血干细胞捐献": 2,
    "遗体与器官捐献": 7
  },
  "specialTiles": {
    "博爱之家/起点格": "每次经过或停留均可获得1点爱心值",
    "志愿者小屋": "停留后需进行“志愿服务培训”，暂停一回合并获得1点爱心值",
    "三献展台": "停留后需挑选一位玩家向其进行科普，由你抽取“博爱挑战”卡提问：答对：你需支付1点爱心值作为奖励；答错：对方需支付1点爱心值作为学费",
    "南大红会": "停留后由主持人抽取“南大红会”卡向你提问（每人仅可触发2次）：答对：直接将一处设施的“见习志愿者”升级为“正式志愿者”；答错：无惩罚；特殊：拥有“南小红”称号的玩家停留，可额外获得2点爱心值",
    "江苏省红十字会": "爱心值首次归零：立即移动至此格，领取“救济金”3点爱心值（仅可触发1次）；正常停留：获得1点爱心值，且下一回合额外行动一次（仅触发最终格效果）",
    "南京市红十字会": "爱心值第二次归零：立即移动至此格，领取“救济金”1点爱心值（仅可触发1次）；正常停留：获得1点爱心值，且下一回合额外前进三格（仅触发最终格效果）"
  },
  "tileRules": {
    "设施格子（22格，13+2+7）": {
      "无偿献血": "志愿服务：献血引导服务；支出/收获：1点爱心值；设施数量：13个",
      "造血干细胞捐献": "志愿服务：造血宣传服务；支出/收获：2点爱心值；设施数量：2个",
      "遗体与器官捐献": "志愿服务：“捐友”慰问服务；支出/收获：2点爱心值；设施数量：7个",
      "首次停留": "玩家需支付对应爱心值并参与志愿服务（下文），完成后成为“见习志愿者”（临时获得该设施卡片，反面朝上）",
      "再次停留": "若“见习志愿者”2次停留，且无其他玩家两次停留，可获得对应爱心值并成为该设施的“正式志愿者”（永久获得该设施卡片，卡片从反面翻至正面），此后每次停留均获得对应爱心值",
      "其他玩家停留": "其他玩家首次停留于已被“见习/正式志愿者”占有的设施时，需向该玩家支付对应爱心值",
      "特殊情况": "其他玩家若先于“见习志愿者”再次停留于该设施，可直接成为“正式志愿者”（卡片移动至该玩家区，并正面朝上）",
      "志愿服务": "由主持人抽取“博爱挑战”卡提问，答对返还支付的爱心值，答错无惩罚"
    },
    "事件格子（8格，4+4）": {
      "热血事件": "玩家亲自抽取“热血事件卡”，触发特殊行动。当玩家累计完成10次“热血事件”，将会获得“南小红”称号",
      "博爱挑战": "由主持人抽取“博爱挑战”卡提问，答对奖励1点爱心值，答错扣除2点爱心值；也可支付1点爱心值直接放弃挑战"
    },
    "特殊格子（6格）": {
      "博爱之家/起点格": "每次经过或停留均可获得1点爱心值",
      "志愿者小屋": "停留后需进行“志愿服务培训”，暂停一回合并获得1点爱心值",
      "三献展台": "停留后需挑选一位玩家向其进行科普，由你抽取“博爱挑战”卡提问：答对：你需支付1点爱心值作为奖励；答错：对方需支付1点爱心值作为学费",
      "南大红会": "停留后由主持人抽取“南大红会”卡向你提问（每人仅可触发2次）：答对：直接将一处设施的“见习志愿者”升级为“正式志愿者”；答错：无惩罚；特殊：拥有“南小红”称号的玩家停留，可额外获得2点爱心值",
      "江苏省红十字会": "爱心值首次归零：立即移动至此格，领取“救济金”3点爱心值（仅可触发1次）；正常停留：获得1点爱心值，且下一回合额外行动一次（仅触发最终格效果）",
      "南京市红十字会": "爱心值第二次归零：立即移动至此格，领取“救济金”1点爱心值（仅可触发1次）；正常停留：获得1点爱心值，且下一回合额外前进三格（仅触发最终格效果）"
    },
    "特殊规则": {
      "成双成对": "触发条件：掷出点数相同的骰子（除6外）；规则效果：额外行动一次（仅触发最终格效果）",
      "六六大顺": "触发条件：掷出12点；规则效果：自动移动至最近的特殊格子，触发效果",
      "大保底": "触发条件：连续两回合无爱心值收获；规则效果：向主动申请领取2点爱心值（仅可触发1次）"
    }
  },
  "uncertainties": [
    "规则书正面“游戏背景”段落因四象限裁切，仅保留可确认短句，首段末尾不完整。",
    "组件表写“游戏地图 1张 36格”，而地图实际印出的带编号设施格为22个，另有6个特殊格与8个事件格（22+6+8=36）；本次按任务要求仅输出22个编号设施格。",
    "规则书“大保底”原文为“向主动申请领取2点爱心值”，语义疑有脱字，按原文保留。",
    "“六六大顺”原文为“自动移动至最近的特殊格子”，未说明最近方向，按原文保留。",
    "规则书页面为双栏排版，四象限放大图在栏间有裁切；已用重叠裁切复核主要条目，个别字句仍以可确认部分为准。"
  ]
};

// 外圈 36 格，从右下角「博爱之家」起顺时针。
export const BOARD = [
  {
    "index": 0,
    "kind": "start",
    "id": "SP-START",
    "name": "博爱之家",
    "short": "起点"
  },
  {
    "index": 1,
    "kind": "facility",
    "id": "FA-MAP-01",
    "name": "中大医院造血采集室",
    "short": "中大医院造血采集室",
    "group": "造血干细胞捐献",
    "service": "造血宣传服务",
    "cost": 2,
    "note": "地图未印价格/爱心值；数值与志愿服务取自规则书“设施格子（22格，13+2+7）”表。顺时针第1格，位于旋转后地图左上角外侧。"
  },
  {
    "index": 2,
    "kind": "facility",
    "id": "FA-MAP-02",
    "name": "市血液献血车一号",
    "short": "市血液献血车一号",
    "group": "无偿献血",
    "service": "献血引导服务",
    "cost": 1,
    "note": "价格未在地图上印出，取自规则书。"
  },
  {
    "index": 3,
    "kind": "event",
    "deck": "challenge",
    "id": "EV-TILE-03",
    "name": "博爱挑战",
    "short": "博爱挑战"
  },
  {
    "index": 4,
    "kind": "facility",
    "id": "FA-MAP-03",
    "name": "省血液献血车一号",
    "short": "省血液献血车一号",
    "group": "无偿献血",
    "service": "献血引导服务",
    "cost": 1,
    "note": "价格未在地图上印出，取自规则书。"
  },
  {
    "index": 5,
    "kind": "facility",
    "id": "FA-MAP-04",
    "name": "东南大学医学院接受站",
    "short": "东南大学医学院接受站",
    "group": "遗体与器官捐献",
    "service": "“捐友”慰问服务",
    "cost": 2,
    "note": "价格未在地图上印出，取自规则书。对应设施卡“南京市红十字遗体捐献东南大学医学院接受站”。"
  },
  {
    "index": 6,
    "kind": "facility",
    "id": "FA-MAP-05",
    "name": "江苏省血液中心",
    "short": "江苏省血液中心",
    "group": "无偿献血",
    "service": "献血引导服务",
    "cost": 1,
    "note": "价格未在地图上印出，取自规则书。"
  },
  {
    "index": 7,
    "kind": "facility",
    "id": "FA-MAP-06",
    "name": "南大鼓楼逸夫馆报告厅",
    "short": "南大鼓楼逸夫馆报告厅",
    "group": "无偿献血",
    "service": "献血引导服务",
    "cost": 1,
    "note": "价格未在地图上印出，取自规则书。对应设施卡“南京大学鼓楼校区（逸夫馆报告厅）”。"
  },
  {
    "index": 8,
    "kind": "event",
    "deck": "event",
    "id": "EV-TILE-08",
    "name": "热血事件",
    "short": "热血事件"
  },
  {
    "index": 9,
    "kind": "facility",
    "id": "FA-MAP-07",
    "name": "南京市“捐友”办公室",
    "short": "南京市“捐友”办公室",
    "group": "遗体与器官捐献",
    "service": "“捐友”慰问服务",
    "cost": 2,
    "note": "价格未在地图上印出，取自规则书。卡面名称为“南京市捐友办公室”。"
  },
  {
    "index": 10,
    "kind": "facility",
    "id": "FA-MAP-08",
    "name": "市血液献血车二号",
    "short": "市血液献血车二号",
    "group": "无偿献血",
    "service": "献血引导服务",
    "cost": 1,
    "note": "价格未在地图上印出，取自规则书。"
  },
  {
    "index": 11,
    "kind": "special",
    "id": "SP-NJ",
    "name": "南京市红十字会",
    "short": "南京市红会"
  },
  {
    "index": 12,
    "kind": "facility",
    "id": "FA-MAP-09",
    "name": "南京医科大学接受站",
    "short": "南京医科大学接受站",
    "group": "遗体与器官捐献",
    "service": "“捐友”慰问服务",
    "cost": 2,
    "note": "价格未在地图上印出，取自规则书。对应设施卡“南京市红十字遗体捐献南京医科大学接受站”。"
  },
  {
    "index": 13,
    "kind": "event",
    "deck": "challenge",
    "id": "EV-TILE-13",
    "name": "博爱挑战",
    "short": "博爱挑战"
  },
  {
    "index": 14,
    "kind": "facility",
    "id": "FA-MAP-10",
    "name": "南京市“捐友”纪念林",
    "short": "南京市“捐友”纪念林",
    "group": "遗体与器官捐献",
    "service": "“捐友”慰问服务",
    "cost": 2,
    "note": "价格未在地图上印出，取自规则书。卡面名称为“南京市捐友纪念林”。"
  },
  {
    "index": 15,
    "kind": "facility",
    "id": "FA-MAP-11",
    "name": "市血液献血车三号",
    "short": "市血液献血车三号",
    "group": "无偿献血",
    "service": "献血引导服务",
    "cost": 1,
    "note": "价格未在地图上印出，取自规则书。"
  },
  {
    "index": 16,
    "kind": "special",
    "id": "SP-JS",
    "name": "江苏省红十字会",
    "short": "江苏省红会"
  },
  {
    "index": 17,
    "kind": "event",
    "deck": "event",
    "id": "EV-TILE-17",
    "name": "热血事件",
    "short": "热血事件"
  },
  {
    "index": 18,
    "kind": "special",
    "id": "SP-EXHIBIT",
    "name": "三献展台",
    "short": "三献展台"
  },
  {
    "index": 19,
    "kind": "facility",
    "id": "FA-MAP-12",
    "name": "中华骨髓库江苏分库",
    "short": "中华骨髓库江苏分库",
    "group": "造血干细胞捐献",
    "service": "造血宣传服务",
    "cost": 2,
    "note": "价格未在地图上印出，取自规则书。对应设施卡“江苏省造血干细胞捐献者资料库管理中心 中华骨髓库江苏分库”。"
  },
  {
    "index": 20,
    "kind": "facility",
    "id": "FA-MAP-13",
    "name": "省血液献血车二号",
    "short": "省血液献血车二号",
    "group": "无偿献血",
    "service": "献血引导服务",
    "cost": 1,
    "note": "价格未在地图上印出，取自规则书。"
  },
  {
    "index": 21,
    "kind": "event",
    "deck": "challenge",
    "id": "EV-TILE-21",
    "name": "博爱挑战",
    "short": "博爱挑战"
  },
  {
    "index": 22,
    "kind": "facility",
    "id": "FA-MAP-14",
    "name": "市血液献血车四号",
    "short": "市血液献血车四号",
    "group": "无偿献血",
    "service": "献血引导服务",
    "cost": 1,
    "note": "价格未在地图上印出，取自规则书。"
  },
  {
    "index": 23,
    "kind": "facility",
    "id": "FA-MAP-15",
    "name": "南京大学接受站",
    "short": "南京大学接受站",
    "group": "遗体与器官捐献",
    "service": "“捐友”慰问服务",
    "cost": 2,
    "note": "价格未在地图上印出，取自规则书。对应设施卡“南京市红十字遗体捐献南京大学接受站”。"
  },
  {
    "index": 24,
    "kind": "facility",
    "id": "FA-MAP-16",
    "name": "南京红十字血液中心",
    "short": "南京红十字血液中心",
    "group": "无偿献血",
    "service": "献血引导服务",
    "cost": 1,
    "note": "价格未在地图上印出，取自规则书。"
  },
  {
    "index": 25,
    "kind": "facility",
    "id": "FA-MAP-17",
    "name": "南大仙林大活多功能厅",
    "short": "南大仙林大活多功能厅",
    "group": "无偿献血",
    "service": "献血引导服务",
    "cost": 1,
    "note": "价格未在地图上印出，取自规则书。金大夫 2026-11-20 确认：此格为南京大学仙林校区大活多功能厅，无偿献血周举办场地，类别属无偿献血（不再是计数反推）；对应设施卡“南京大学仙林校区（敬文学生活动中心一楼多功能厅）”。"
  },
  {
    "index": 26,
    "kind": "event",
    "deck": "event",
    "id": "EV-TILE-26",
    "name": "热血事件",
    "short": "热血事件"
  },
  {
    "index": 27,
    "kind": "facility",
    "id": "FA-MAP-18",
    "name": "南京市红十字眼库",
    "short": "南京市红十字眼库",
    "group": "遗体与器官捐献",
    "service": "“捐友”慰问服务",
    "cost": 2,
    "note": "价格未在地图上印出，取自规则书。卡面名称为“南京红十字眼库”。"
  },
  {
    "index": 28,
    "kind": "facility",
    "id": "FA-MAP-19",
    "name": "省血液献血车三号",
    "short": "省血液献血车三号",
    "group": "无偿献血",
    "service": "献血引导服务",
    "cost": 1,
    "note": "价格未在地图上印出，取自规则书。"
  },
  {
    "index": 29,
    "kind": "special",
    "id": "SP-NJU",
    "name": "南大红会",
    "short": "南大红会"
  },
  {
    "index": 30,
    "kind": "facility",
    "id": "FA-MAP-20",
    "name": "南大苏州南雍楼大厅",
    "short": "南大苏州南雍楼大厅",
    "group": "无偿献血",
    "service": "献血引导服务",
    "cost": 1,
    "note": "价格未在地图上印出，取自规则书。对应设施卡“南京大学苏州校区（南雍楼大厅）”。"
  },
  {
    "index": 31,
    "kind": "event",
    "deck": "challenge",
    "id": "EV-TILE-31",
    "name": "博爱挑战",
    "short": "博爱挑战"
  },
  {
    "index": 32,
    "kind": "special",
    "id": "SP-VOLUNTEER",
    "name": "志愿者小屋",
    "short": "志愿者小屋"
  },
  {
    "index": 33,
    "kind": "facility",
    "id": "FA-MAP-21",
    "name": "南京中医药大学接受站",
    "short": "南京中医药大学接受站",
    "group": "遗体与器官捐献",
    "service": "“捐友”慰问服务",
    "cost": 2,
    "note": "价格未在地图上印出，取自规则书。对应设施卡“南京市红十字遗体捐献南京中医药大学接受站”。"
  },
  {
    "index": 34,
    "kind": "event",
    "deck": "event",
    "id": "EV-TILE-34",
    "name": "热血事件",
    "short": "热血事件"
  },
  {
    "index": 35,
    "kind": "facility",
    "id": "FA-MAP-22",
    "name": "省血液献血车四号",
    "short": "省血液献血车四号",
    "group": "无偿献血",
    "service": "献血引导服务",
    "cost": 1,
    "note": "价格未在地图上印出，取自规则书。"
  }
];

export const BOARD_SIZE = BOARD.length;
export const TILE_BY_INDEX = Object.fromEntries(BOARD.map((tile) => [tile.index, tile]));
export const SPECIAL_INDEX = Object.fromEntries(BOARD.filter((t) => t.kind === "special" || t.kind === "start").map((t) => [t.name, t.index]));

export const QUESTIONS = [
  {
    "id": "BT-01-001",
    "sheet": "博爱挑战正面1",
    "index": 1,
    "category": "无偿献血",
    "kind": "single",
    "question": "1.我国提倡的献血年龄范围是",
    "options": [
      "A. 16—55周岁",
      "B. 18—55周岁",
      "C. 18—60周岁",
      "D. 20—60周岁"
    ],
    "answer": "B. 18—55周岁",
    "explanation": "《献血法》第二条提倡18-55周岁健康公民自愿献血。符合健康检查要求的多次献血者主动要求再次献血的，年龄可延长至60周岁。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-01-002",
    "sheet": "博爱挑战正面1",
    "index": 2,
    "category": "无偿献血",
    "kind": "single",
    "question": "2.无偿献血男性体重的最低要求是",
    "options": [
      "A. 45公斤",
      "B. 50公斤",
      "C. 55公斤",
      "D. 60公斤"
    ],
    "answer": "B. 50公斤",
    "explanation": "《献血者健康检查要求》规定男性体重≥50公斤，女性≥45公斤。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-01-003",
    "sheet": "博爱挑战正面1",
    "index": 3,
    "category": "无偿献血",
    "kind": "single",
    "question": "3.我国健康公民一次捐献全血，最多可以捐献多少毫升",
    "options": [
      "A. 200毫升",
      "B. 400毫升",
      "C. 600毫升",
      "D. 800毫升"
    ],
    "answer": "B. 400毫升",
    "explanation": "《献血法》第九条规定，单次全血采集量一般为200毫升，最多不得超过400毫升。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-01-004",
    "sheet": "博爱挑战正面1",
    "index": 4,
    "category": "无偿献血",
    "kind": "single",
    "question": "4.与献全血献比，成分献血特点是",
    "options": [
      "A. 只采集血液中的某一种成分，其余成分回输",
      "B. 只适用于患者，不需要献血者参与",
      "C. 会导致献血者永久减少某类血细胞",
      "D. 采集时间比全血献血更短"
    ],
    "answer": "A. 只采集血液中的某一种成分，其余成分回输",
    "explanation": "成分献血根据患者需求采集特定成分，其余血液成分回输给献血者。",
    "confidence": "medium",
    "notes": "题干'与献全血献比'按卡面原文保留，疑为'与献全血相比'之误。"
  },
  {
    "id": "BT-01-005",
    "sheet": "博爱挑战正面1",
    "index": 5,
    "category": "无偿献血",
    "kind": "single",
    "question": "5.捐献全血后，至少需要间隔多长时间才能进行成分献血",
    "options": [
      "A. 2周",
      "B. 1个月",
      "C. 3个月",
      "D. 6个月"
    ],
    "answer": "C. 3个月",
    "explanation": "《献血者健康检查要求》规定，全血捐献后与单采血小板间隔不少于3个月。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-01-006",
    "sheet": "博爱挑战正面1",
    "index": 6,
    "category": "无偿献血",
    "kind": "single",
    "question": "6.成分献血后，至少需要间隔多长时间才能捐献全血",
    "options": [
      "A. 2周",
      "B. 4周",
      "C. 3个月",
      "D. 6个月"
    ],
    "answer": "B. 4周",
    "explanation": "《献血者健康检查要求》规定，单采血小板后与全血献血间隔不少于4周。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-01-007",
    "sheet": "博爱挑战正面1",
    "index": 7,
    "category": "无偿献血",
    "kind": "single",
    "question": "7.我国两次成分献血捐献的最短间隔时间一般是多少",
    "options": [
      "A. 7天",
      "B. 14天",
      "C. 28天",
      "D. 3个月"
    ],
    "answer": "B. 14天",
    "explanation": "《献血者健康检查要求》规定，两次单采血小板间隔不少于2周（14天）。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-01-008",
    "sheet": "博爱挑战正面1",
    "index": 8,
    "category": "无偿献血",
    "kind": "single",
    "question": "8.单采血小板每年最多可捐献多少次",
    "options": [
      "A. 12次",
      "B. 20次",
      "C. 24次",
      "D. 不限次数"
    ],
    "answer": "C. 24次",
    "explanation": "《献血者健康检查要求》规定，单采血小板每年捐献次数一般不超过24次。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-01-009",
    "sheet": "博爱挑战正面1",
    "index": 9,
    "category": "无偿献血",
    "kind": "single",
    "question": "9.一袋全血分离出的红细胞，在2—6°C条件下可保存多长时间",
    "options": [
      "A. 5天",
      "B. 15天",
      "C. 35天",
      "D. 60天"
    ],
    "answer": "C. 35天",
    "explanation": "红细胞制品在规范保存条件下（2-6°C）一般可保存35天。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-01-010",
    "sheet": "博爱挑战正面1",
    "index": 10,
    "category": "无偿献血",
    "kind": "single",
    "question": "10.单采血小板的采集过程通常需要多长时间",
    "options": [
      "A. 5—10分钟",
      "B. 15—30分钟",
      "C. 40—90分钟",
      "D. 2小时以上"
    ],
    "answer": "C. 40—90分钟",
    "explanation": "单采血小板需利用血细胞分离机分离血液成分，采集时间较长，通常为40-90分钟。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-01-011",
    "sheet": "博爱挑战正面1",
    "index": 11,
    "category": "无偿献血",
    "kind": "single",
    "question": "11.一袋血小板的保存期有多长",
    "options": [
      "A. 5天",
      "B. 15天",
      "C. 30天",
      "D. 60天"
    ],
    "answer": "A. 5天",
    "explanation": "血小板需在22±2°C震荡保存，有效期仅为5天，保存期极短",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-01-012",
    "sheet": "博爱挑战正面1",
    "index": 12,
    "category": "无偿献血",
    "kind": "single",
    "question": "12.世界献血者日是哪一天",
    "options": [
      "A. 5月8日",
      "B. 6月14日",
      "C. 7月1日",
      "D. 12月5日"
    ],
    "answer": "B. 6月14日",
    "explanation": "6月14日为世界献血者日，纪念发现ABO血型系统的卡尔·兰德斯坦纳。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-01-013",
    "sheet": "博爱挑战正面1",
    "index": 13,
    "category": "无偿献血",
    "kind": "single",
    "question": "13.《中华人民共和国献血法》的实施时间是",
    "options": [
      "A. 1997年10月1日",
      "B. 1998年10月1日",
      "C. 1999年10月1日",
      "D. 2000年10月1日"
    ],
    "answer": "B. 1998年10月1日",
    "explanation": "《献血法》自1998年10月1日起施行，确立了无偿献血制度。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-01-014",
    "sheet": "博爱挑战正面1",
    "index": 14,
    "category": "无偿献血",
    "kind": "single",
    "question": "14.我国实行的献血制度是",
    "options": [
      "A. 有偿献血",
      "B. 义务献血",
      "C. 无偿献血",
      "D. 强制献血"
    ],
    "answer": "C. 无偿献血",
    "explanation": "《献血法》第二条规定，国家实行无偿献血制度。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-01-015",
    "sheet": "博爱挑战正面1",
    "index": 15,
    "category": "无偿献血",
    "kind": "single",
    "question": "15.国家鼓励率先献血的人群不包括",
    "options": [
      "A. 国家工作人员",
      "B. 现役军人",
      "C. 高等学校在校学生",
      "D. 医务人员"
    ],
    "answer": "D. 医务人员",
    "explanation": "《献血法》第七条规定鼓励上述人员率先献血，发挥表率作用",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-01-016",
    "sheet": "博爱挑战正面1",
    "index": 16,
    "category": "无偿献血",
    "kind": "single",
    "question": "16.献血后的血液为什么不能立即用于临床",
    "options": [
      "A. 需要人工制造血液",
      "B. 需要等待血液自然成熟",
      "C. 需要经过检测，确保血液安全",
      "D. 需要长期保存观察"
    ],
    "answer": "C. 需要经过检测，确保血液安全",
    "explanation": "《献血法》第十条规定，采集的血液必须经过检测，合格后方能用于临床。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-01-017",
    "sheet": "博爱挑战正面1",
    "index": 17,
    "category": "无偿献血",
    "kind": "single",
    "question": "17.单采血小板每次采集量最多不得超过",
    "options": [
      "A. 0.5个治疗单位",
      "B. 1个治疗单位",
      "C. 2个治疗单位",
      "D. 3个治疗单位"
    ],
    "answer": "",
    "explanation": "单采血小板时，通常每次捐献1至2个治疗单位，具体数值需通过献血前检测确定。",
    "confidence": "low",
    "notes": "卡面选项区无下划线，原卡未标注正确答案，无法从卡面确定；解析称'每次捐献1至2个治疗单位'，仅供参考，未据此推断填空。"
  },
  {
    "id": "BT-01-018",
    "sheet": "博爱挑战正面1",
    "index": 18,
    "category": "无偿献血",
    "kind": "single",
    "question": "18.两次全血献血的时间间隔不得少于",
    "options": [
      "A. 3个月",
      "B. 4个月",
      "C. 6个月",
      "D. 12个月"
    ],
    "answer": "C. 6个月",
    "explanation": "《献血法》第九条规定，两次全血采集间隔期不少于6个月。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-01-019",
    "sheet": "博爱挑战正面1",
    "index": 19,
    "category": "无偿献血",
    "kind": "single",
    "question": "19.为确保献血者身体健康，采血中使用过的器材应如何处理",
    "options": [
      "A. 严格消毒后再次使用",
      "B. 用后必须销毁",
      "C. 用后保存，不得销毁",
      "D. 清洗后重复使用"
    ],
    "answer": "B. 用后必须销毁",
    "explanation": "《献血法》第十条规定，一次性采血器材用后必须销毁，杜绝交叉感染。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-01-020",
    "sheet": "博爱挑战正面1",
    "index": 20,
    "category": "无偿献血",
    "kind": "single",
    "question": "20.无偿献血证书的作用是",
    "options": [
      "A. 享受法定用血优惠的主要凭证",
      "B. 享受医疗保险的主要凭证",
      "C. 是享受税收减免的主要凭证",
      "D. 享受交通优惠的主要凭证"
    ],
    "answer": "A. 享受法定用血优惠的主要凭证",
    "explanation": "献血证是荣誉，也是献血者及其亲属依法享受用血费用减免的凭证。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-01-021",
    "sheet": "博爱挑战正面1",
    "index": 21,
    "category": "无偿献血",
    "kind": "single",
    "question": "21.献血后，针眼处应压迫止血",
    "options": [
      "A. 1—2分钟",
      "B. 3—5分钟",
      "C. 5—10分钟",
      "D. 10—15分钟"
    ],
    "answer": "B. 3—5分钟",
    "explanation": "按压3-5分钟可有效止血，避免皮下淤血。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-01-022",
    "sheet": "博爱挑战正面1",
    "index": 22,
    "category": "无偿献血",
    "kind": "single",
    "question": "22.以下哪种血型被称为“万能供血者”",
    "options": [
      "A. A型",
      "B. B型",
      "C. O型",
      "D. AB型"
    ],
    "answer": "C. O型",
    "explanation": "O型血红细胞无A、B抗原，在紧急情况下可少量输给其他血型患者。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-01-023",
    "sheet": "博爱挑战正面1",
    "index": 23,
    "category": "无偿献血",
    "kind": "single",
    "question": "23.献血前不宜吃什么",
    "options": [
      "A. 清淡食物",
      "B. 油腻食物",
      "C. 水果",
      "D. 蔬菜"
    ],
    "answer": "B. 油腻食物",
    "explanation": "高脂食物易导致血液乳糜，影响检测结果和血液质量。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-01-024",
    "sheet": "博爱挑战正面1",
    "index": 24,
    "category": "无偿献血",
    "kind": "single",
    "question": "24.献血后出现头晕、乏力，正确的处理方式是",
    "options": [
      "A. 立即站立活动",
      "B. 平躺，头低位，饮用糖水",
      "C. 大量进食高蛋白食物",
      "D. 立即跑步锻炼"
    ],
    "answer": "B. 平躺，头低位，饮用糖水",
    "explanation": "平躺休息并补充糖水，可有效缓解因血容量暂时减少引起的不适。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-02-001",
    "sheet": "博爱挑战正面2",
    "index": 1,
    "category": "遗体器官",
    "kind": "single",
    "question": "1.我国公民进行遗体与器官捐献意愿登记的最低年龄要求是",
    "options": [
      "A. 18周岁",
      "B. 20周岁",
      "C. 22周岁",
      "D. 24周岁"
    ],
    "answer": "A. 18周岁",
    "explanation": "《人体器官捐献和移植条例》第九条规定，具有完全民事行为能力的公民方可自主决定捐献，年满18周岁为基本条件。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-02-002",
    "sheet": "博爱挑战正面2",
    "index": 2,
    "category": "遗体器官",
    "kind": "single",
    "question": "2.以下哪个渠道不能进行遗体与器官捐献志愿登记",
    "options": [
      "A. 中国人体器官捐献公众号",
      "B. 当地红十字会器官捐献管理机构",
      "C. 中国人体器官捐献管理中心官网",
      "D. 医院急诊科"
    ],
    "answer": "D. 医院急诊科",
    "explanation": "医院急诊科不是常规登记渠道，登记应通过红十字会或官方平台完成。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-02-003",
    "sheet": "博爱挑战正面2",
    "index": 3,
    "category": "遗体器官",
    "kind": "single",
    "question": "3.根据我国《民法典》，人体器官买卖属于?",
    "options": [
      "A. 民事合法交易",
      "B. 刑事违法行为",
      "C. 灰色民间交易",
      "D. 行政违规行为"
    ],
    "answer": "B. 刑事违法行为",
    "explanation": "《人体器官捐献和移植条例》第六条规定，任何组织或个人不得以任何形式买卖人体器官，违者依法追究刑事责任。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-02-004",
    "sheet": "博爱挑战正面2",
    "index": 4,
    "category": "遗体器官",
    "kind": "single",
    "question": "4.我国从哪一天起，公民自愿无偿捐献成为器官唯一合法来源?",
    "options": [
      "A. 2010年1月1日",
      "B. 2015年1月1日",
      "C. 2020年1月1日",
      "D. 2025年1月1日"
    ],
    "answer": "B. 2015年1月1日",
    "explanation": "2015年1月1日起，我国全面停止使用死囚器官，公民自愿捐献成为唯一合法来源。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-02-005",
    "sheet": "博爱挑战正面2",
    "index": 5,
    "category": "遗体器官",
    "kind": "single",
    "question": "5.我国活体器官捐献的接受对象限定为",
    "options": [
      "A. 任何人",
      "B. 配偶、直系血亲或三代以内旁系血亲",
      "C. 仅限直系血亲",
      "D. 仅限配偶"
    ],
    "answer": "B. 配偶、直系血亲或三代以内旁系血亲",
    "explanation": "《人体器官捐献和移植条例》第十一条规定，活体器官的接受人限于上述亲属关系。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-02-006",
    "sheet": "博爱挑战正面2",
    "index": 6,
    "category": "遗体器官",
    "kind": "single",
    "question": "6.人体器官捐献的年龄一般不宜超过多少岁（非绝对限制）",
    "options": [
      "A. 55岁",
      "B. 65岁",
      "C. 75岁",
      "D. 85岁"
    ],
    "answer": "B. 65岁",
    "explanation": "年龄不是绝对限制，需由专业医疗人员综合评估器官功能状况。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-02-007",
    "sheet": "博爱挑战正面2",
    "index": 7,
    "category": "遗体器官",
    "kind": "single",
    "question": "7.眼角膜属于下面哪一类捐献范畴",
    "options": [
      "A. 细胞捐献",
      "B. 组织捐献",
      "C. 完整大器官捐献",
      "D. 血液捐献"
    ],
    "answer": "B. 组织捐献",
    "explanation": "《人体器官捐献和移植条例》第二条明确，角膜属于人体组织，非器官捐献范畴。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-02-008",
    "sheet": "博爱挑战正面2",
    "index": 8,
    "category": "遗体器官",
    "kind": "single",
    "question": "8.器官捐献需要遵循的原则是",
    "options": [
      "A. 自愿、无偿",
      "B. 自愿、有偿",
      "C. 强制、无偿",
      "D. 强制、有偿"
    ],
    "answer": "A. 自愿、无偿",
    "explanation": "《人体器官捐献和移植条例》第八条规定，人体器官捐献应当遵循自愿、无偿的原则。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-02-009",
    "sheet": "博爱挑战正面2",
    "index": 9,
    "category": "遗体器官",
    "kind": "single",
    "question": "9.完成器官捐献志愿登记后是否一定能实现捐献",
    "options": [
      "A. 是",
      "B. 否，需经医学评估和家属同意",
      "C. 仅能捐献一个器官",
      "D. 登记后不可撤销"
    ],
    "answer": "B. 否，需经医学评估和家属同意",
    "explanation": "最终能否捐献需经专家评估器官功能，并取得直系亲属的书面同意。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-02-010",
    "sheet": "博爱挑战正面2",
    "index": 10,
    "category": "遗体器官",
    "kind": "single",
    "question": "10.器官捐献者的器官分配原则是?",
    "options": [
      "A. 以出价高者优先",
      "B. 以户籍所在地优先",
      "C. 公平、公正、公开，依据病情紧急和匹配度",
      "D. 以登记时间先后顺序分配"
    ],
    "answer": "C. 公平、公正、公开，依据病情紧急和匹配度",
    "explanation": "《人体器官捐献和移植条例》第二十条规定，器官分配应符合医疗需要，遵循公平、公正和公开原则。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-02-011",
    "sheet": "博爱挑战正面2",
    "index": 11,
    "category": "遗体器官",
    "kind": "single",
    "question": "11.器官捐献的常见器官不包括",
    "options": [
      "A. 肾脏",
      "B. 肝脏",
      "C. 心脏",
      "D. 骨髓"
    ],
    "answer": "D. 骨髓",
    "explanation": "骨髓（造血干细胞）属于组织/细胞捐献，非人体器官捐献范畴。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-02-012",
    "sheet": "博爱挑战正面2",
    "index": 12,
    "category": "遗体器官",
    "kind": "single",
    "question": "12.器官捐献的潜在捐献者主要来自",
    "options": [
      "A. 所有自然死亡者",
      "B. 经抢救无效、生命无法逆转的危重患者",
      "C. 自愿登记的活体捐献者",
      "D. 所有住院患者"
    ],
    "answer": "B. 经抢救无效、生命无法逆转的危重患者",
    "explanation": "公民逝世后器官捐献的潜在捐献者多为因严重脑损伤导致脑死亡的患者。",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "BT-02-013",
    "sheet": "博爱挑战正面2",
    "index": 13,
    "category": "造血干细胞",
    "kind": "single",
    "question": "1.加入中华骨髓库的最高登记年龄",
    "options": [
      "A. 40周岁",
      "B. 45周岁",
      "C. 50周岁",
      "D. 55周岁"
    ],
    "answer": "B. 45周岁",
    "explanation": "凡年龄在18-45周岁、符合无偿献血健康要求的公民，均可登记加入中华骨髓库，成为造血干细胞捐献志愿者。",
    "confidence": "high",
    "notes": "该分类题号在卡面重新从1开始，index 为全 Sheet 连续序号。"
  },
  {
    "id": "BT-02-014",
    "sheet": "博爱挑战正面2",
    "index": 14,
    "category": "造血干细胞",
    "kind": "single",
    "question": "2.造血干细胞主要作用是什么",
    "options": [
      "A. 制造各种血细胞",
      "B. 提供能量",
      "C. 修复骨骼",
      "D. 运输氧气"
    ],
    "answer": "A. 制造各种血细胞",
    "explanation": "造血干细胞是血细胞的“种子”，能分化产生红细胞、白细胞和血小板。",
    "confidence": "high",
    "notes": "该分类题号在卡面重新从1开始，index 为全 Sheet 连续序号。"
  },
  {
    "id": "BT-02-015",
    "sheet": "博爱挑战正面2",
    "index": 15,
    "category": "造血干细胞",
    "kind": "single",
    "question": "3.造血干细胞志愿捐献者的入库健康条件与以下哪项标准相同",
    "options": [
      "A. 公务员体检标准",
      "B. 无偿献血健康体检标准",
      "C. 入伍体检标准",
      "D. 教师资格体检标准"
    ],
    "answer": "B. 无偿献血健康体检标准",
    "explanation": "造血干细胞志愿者的健康条件参考无偿献血健康检查标准。",
    "confidence": "high",
    "notes": "该分类题号在卡面重新从1开始，index 为全 Sheet 连续序号。"
  },
  {
    "id": "BT-02-016",
    "sheet": "博爱挑战正面2",
    "index": 16,
    "category": "造血干细胞",
    "kind": "single",
    "question": "4.以下哪项不是造血干细胞志愿捐献者的基本条件",
    "options": [
      "A. 年龄18—45周岁",
      "B. 身体健康、符合献血条件",
      "C. 有献血经历",
      "D. 近视度数不得超过400度"
    ],
    "answer": "D. 近视度数不得超过400度",
    "explanation": "近视程度并非全国统一规定的硬性条件，主要看是否患有血液系统疾病。",
    "confidence": "high",
    "notes": "该分类题号在卡面重新从1开始，index 为全 Sheet 连续序号。"
  },
  {
    "id": "BT-02-017",
    "sheet": "博爱挑战正面2",
    "index": 17,
    "category": "造血干细胞",
    "kind": "single",
    "question": "5.造血干细胞志愿捐献者完成登记入库后，若配型成功将最先进行",
    "options": [
      "A. 高分辨检测",
      "B. 全面体检",
      "C. 初筛（联系确认意愿）",
      "D. 采集"
    ],
    "answer": "C. 初筛（联系确认意愿）",
    "explanation": "配型成功后需联系志愿者确认捐献意愿，方可进入后续流程。",
    "confidence": "high",
    "notes": "该分类题号在卡面重新从1开始，index 为全 Sheet 连续序号。"
  },
  {
    "id": "BT-02-018",
    "sheet": "博爱挑战正面2",
    "index": 18,
    "category": "造血干细胞",
    "kind": "single",
    "question": "6.造血干细胞捐献前需要",
    "options": [
      "A. 选择患者",
      "B. 进行HLA配型",
      "C. 购买保险",
      "D. 签署商业合同"
    ],
    "answer": "B. 进行HLA配型",
    "explanation": "HLA（人类白细胞抗原）配型是判断志愿者与患者是否匹配的关键依据。",
    "confidence": "high",
    "notes": "该分类题号在卡面重新从1开始，index 为全 Sheet 连续序号。"
  },
  {
    "id": "BT-02-019",
    "sheet": "博爱挑战正面2",
    "index": 19,
    "category": "造血干细胞",
    "kind": "single",
    "question": "7.目前中华骨髓库主要采集哪种造血干细胞",
    "options": [
      "A. 骨髓造血干细胞",
      "B. 外周血造血干细胞",
      "C. 脐带血造血干细胞",
      "D. 胚胎造血干细胞"
    ],
    "answer": "B. 外周血造血干细胞",
    "explanation": "90%以上通过外周血采集，过程类似成分献血，安全便捷。",
    "confidence": "high",
    "notes": "该分类题号在卡面重新从1开始，index 为全 Sheet 连续序号。"
  },
  {
    "id": "BT-02-020",
    "sheet": "博爱挑战正面2",
    "index": 20,
    "category": "造血干细胞",
    "kind": "single",
    "question": "8.捐献外周血造血干细胞前，通常需要注射什么药物",
    "options": [
      "A. 抗生素",
      "B. 动员剂",
      "C. 抗凝血剂",
      "D. 麻醉剂"
    ],
    "answer": "B. 动员剂",
    "explanation": "注射动员剂可将骨髓中造血干细胞动员到外周血中便于采集。",
    "confidence": "high",
    "notes": "该分类题号在卡面重新从1开始，index 为全 Sheet 连续序号。"
  },
  {
    "id": "BT-02-021",
    "sheet": "博爱挑战正面2",
    "index": 21,
    "category": "造血干细胞",
    "kind": "single",
    "question": "9.造血干细胞志愿捐献者入库的样本采集方式通常是",
    "options": [
      "A. 抽取骨髓液",
      "B. 采集约8—10毫升静脉血",
      "C. 采集指尖血",
      "D. 采集头发样本"
    ],
    "answer": "B. 采集约8—10毫升静脉血",
    "explanation": "入库时只需采集少量静脉血进行HLA分型检测，简单安全。",
    "confidence": "high",
    "notes": "该分类题号在卡面重新从1开始，index 为全 Sheet 连续序号。"
  },
  {
    "id": "BT-02-022",
    "sheet": "博爱挑战正面2",
    "index": 22,
    "category": "造血干细胞",
    "kind": "single",
    "question": "10.造血干细胞捐献能用于治疗以下哪种疾病",
    "options": [
      "A. 白血病",
      "B. 感冒",
      "C. 骨折",
      "D. 高血压"
    ],
    "answer": "A. 白血病",
    "explanation": "造血干细胞移植是治疗白血病、再生障碍性贫血等血液疾病的有效方法。",
    "confidence": "high",
    "notes": "该分类题号在卡面重新从1开始，index 为全 Sheet 连续序号。"
  },
  {
    "id": "BT-02-023",
    "sheet": "博爱挑战正面2",
    "index": 23,
    "category": "造血干细胞",
    "kind": "single",
    "question": "11.造血干细胞捐献遵循什么原则",
    "options": [
      "A. 自愿、无偿",
      "B. 有偿、自愿",
      "C. 强制、无偿",
      "D. 自愿、有偿"
    ],
    "answer": "A. 自愿、无偿",
    "explanation": "造血干细胞捐献遵循自愿、无偿的人道主义原则。",
    "confidence": "high",
    "notes": "该分类题号在卡面重新从1开始，index 为全 Sheet 连续序号。"
  },
  {
    "id": "BT-02-024",
    "sheet": "博爱挑战正面2",
    "index": 24,
    "category": "造血干细胞",
    "kind": "single",
    "question": "12.捐献造血干细胞会对捐献者健康造成长期影响吗",
    "options": [
      "A. 会，无法恢复",
      "B. 不会，干细胞可再生",
      "C. 不确定",
      "D. 会造成永久性损伤"
    ],
    "answer": "B. 不会，干细胞可再生",
    "explanation": "造血干细胞再生能力强，捐献后1-2周内可恢复至原有水平，不影响健康。",
    "confidence": "high",
    "notes": "该分类题号在卡面重新从1开始，index 为全 Sheet 连续序号。"
  },
  {
    "id": "ND-01-001",
    "sheet": "南大红会正面",
    "index": 1,
    "category": "其他",
    "kind": "short",
    "question": "1.请列举出至少5支南大红会学生分会服务队的名称",
    "options": [],
    "answer": "综事星火、综事同心、综事偕行、博爱三献、博爱青春、博爱人道、生命三救、生命同伴、生命防艾",
    "explanation": "",
    "confidence": "high",
    "notes": "卡面仅有“答案：”，无独立解析栏。"
  },
  {
    "id": "ND-01-002",
    "sheet": "南大红会正面",
    "index": 2,
    "category": "其他",
    "kind": "short",
    "question": "2.校园活动现场，同学们挽袖献血，献血车见证为生命助力的选择。请判断，该活动属于南大红会哪个中心？",
    "options": [],
    "answer": "博爱志愿服务中心\n南京大学献血周",
    "explanation": "",
    "confidence": "high",
    "notes": "卡面仅有“答案：”，无独立解析栏。"
  },
  {
    "id": "ND-01-003",
    "sheet": "南大红会正面",
    "index": 3,
    "category": "其他",
    "kind": "short",
    "question": "3.街头献血车内，志愿者引导秩序、讲解献血流程，帮助陌生人完成生命接力。请判断，该活动属于南大红会哪个中心？",
    "options": [],
    "answer": "博爱志愿服务中心\n街头献血车服务项目",
    "explanation": "",
    "confidence": "high",
    "notes": "卡面仅有“答案：”，无独立解析栏。"
  },
  {
    "id": "ND-01-004",
    "sheet": "南大红会正面",
    "index": 4,
    "category": "其他",
    "kind": "short",
    "question": "4.部分血液经过专业设备分离，采集特定成分满足临床需求。请判断，该活动属于南大红会哪个中心？",
    "options": [],
    "answer": "博爱志愿服务中心\n成分献血",
    "explanation": "",
    "confidence": "high",
    "notes": "卡面仅有“答案：”，无独立解析栏。"
  },
  {
    "id": "ND-01-005",
    "sheet": "南大红会正面",
    "index": 5,
    "category": "其他",
    "kind": "short",
    "question": "5.这里聚焦全球气候变化，帮助青年理解气候风险，并在社区采取适应行动。请判断，该活动属于南大红会哪个中心？",
    "options": [],
    "answer": "苏州分部\n“Y-adapt”青年气候行动项目",
    "explanation": "",
    "confidence": "high",
    "notes": "卡面仅有“答案：”，无独立解析栏。"
  },
  {
    "id": "ND-01-006",
    "sheet": "南大红会正面",
    "index": 6,
    "category": "其他",
    "kind": "short",
    "question": "6.一场卡牌游戏展开，参与者通过策略对抗，学习国际人道法知识。请判断，该活动属于南大红会哪个中心？",
    "options": [],
    "answer": "博爱志愿服务中心\n平谷卫道（人道法主题桌游）",
    "explanation": "",
    "confidence": "high",
    "notes": "卡面仅有“答案：”，无独立解析栏。"
  },
  {
    "id": "ND-01-007",
    "sheet": "南大红会正面",
    "index": 7,
    "category": "其他",
    "kind": "short",
    "question": "7.青年志愿者陪伴视障伙伴，一起奔跑、交流同行，推动残健融合。请判断，该活动属于南大红会哪个中心？",
    "options": [],
    "answer": "博爱志愿服务中心\n南小红跑团",
    "explanation": "",
    "confidence": "high",
    "notes": "卡面仅有“答案：”，无独立解析栏。"
  },
  {
    "id": "ND-01-008",
    "sheet": "南大红会正面",
    "index": 8,
    "category": "其他",
    "kind": "short",
    "question": "8.一双手成为交流语言，志愿者学习手语，走近听障群体。请判断，该活动属于南大红会哪个中心？",
    "options": [],
    "answer": "博爱志愿服务中心\n手语角",
    "explanation": "",
    "confidence": "high",
    "notes": "卡面仅有“答案：”，无独立解析栏。"
  },
  {
    "id": "ND-01-009",
    "sheet": "南大红会正面",
    "index": 9,
    "category": "其他",
    "kind": "short",
    "question": "9.公益摊位摆满手工艺品，每一次购买与互动，都传递助残温暖。请判断，该活动属于南大红会哪个中心？",
    "options": [],
    "answer": "博爱志愿服务中心\n助残主题爱心义卖",
    "explanation": "",
    "confidence": "high",
    "notes": "卡面仅有“答案：”，无独立解析栏。"
  },
  {
    "id": "ND-01-010",
    "sheet": "南大红会正面",
    "index": 10,
    "category": "其他",
    "kind": "short",
    "question": "10.一场围绕人道法的课堂，学习冲突环境下，对生命与尊严的保护。请判断，该活动属于南大红会哪个中心？",
    "options": [],
    "answer": "博爱志愿服务中心\n探索人道法",
    "explanation": "",
    "confidence": "high",
    "notes": "卡面仅有“答案：”，无独立解析栏。"
  },
  {
    "id": "ND-01-011",
    "sheet": "南大红会正面",
    "index": 11,
    "category": "其他",
    "kind": "short",
    "question": "11.模拟场景正在展开，参与者学习保护平民，理解人道理念。请判断，该活动属于南大红会哪个中心？",
    "options": [],
    "answer": "博爱志愿服务中心\n“瑞德十字”国际人道法战地情景体验活动",
    "explanation": "",
    "confidence": "high",
    "notes": "卡面仅有“答案：”，无独立解析栏。"
  },
  {
    "id": "ND-01-012",
    "sheet": "南大红会正面",
    "index": 12,
    "category": "其他",
    "kind": "short",
    "question": "12.青年之间互动交流，学习同理心与反歧视，传递包容和平理念。请判断，该活动属于南大红会哪个中心？",
    "options": [],
    "answer": "生命健康主题教育中心\n“青春善言行（YABC）”同伴教育",
    "explanation": "",
    "confidence": "high",
    "notes": "卡面仅有“答案：”，无独立解析栏。"
  },
  {
    "id": "ND-01-013",
    "sheet": "南大红会正面",
    "index": 13,
    "category": "其他",
    "kind": "short",
    "question": "13.每年12月1日前后，校园开展宣传，科普艾滋防治知识。请判断，该活动属于南大红会哪个中心？",
    "options": [],
    "answer": "生命健康主题教育中心\n防艾月系列主题活动",
    "explanation": "",
    "confidence": "high",
    "notes": "卡面仅有“答案：”，无独立解析栏。"
  },
  {
    "id": "ND-01-014",
    "sheet": "南大红会正面",
    "index": 14,
    "category": "其他",
    "kind": "short",
    "question": "14.每年3月24日前后，校园开展科普宣传，提升结核防护意识。请判断，该活动属于南大红会哪个中心？",
    "options": [],
    "answer": "生命健康主题教育中心\n防结核周系列活动",
    "explanation": "",
    "confidence": "high",
    "notes": "卡面仅有“答案：”，无独立解析栏。"
  },
  {
    "id": "ND-01-015",
    "sheet": "南大红会正面",
    "index": 15,
    "category": "其他",
    "kind": "short",
    "question": "15.一场互动推理游戏展开，参与者通过角色体验，学习艾滋病防治知识。请判断，该活动属于南大红会哪个中心？",
    "options": [],
    "answer": "生命健康主题教育中心\n艾瓦隆：骑士（防艾主题桌游）",
    "explanation": "",
    "confidence": "high",
    "notes": "卡面仅有“答案：”，无独立解析栏。"
  },
  {
    "id": "ND-01-016",
    "sheet": "南大红会正面",
    "index": 16,
    "category": "其他",
    "kind": "short",
    "question": "16.志愿者学习急救技能，掌握CPR与包扎方法，守护校园安全。请判断，该活动属于南大红会哪个中心？",
    "options": [],
    "answer": "生命健康主题教育中心\n急救培训",
    "explanation": "",
    "confidence": "high",
    "notes": "卡面仅有“答案：”，无独立解析栏。"
  },
  {
    "id": "ND-01-017",
    "sheet": "南大红会正面",
    "index": 17,
    "category": "其他",
    "kind": "short",
    "question": "17.同学参与打卡竞赛，寻找校园AED设备，学习急救使用方法。请判断，该活动属于南大红会哪个中心？",
    "options": [],
    "answer": "博爱志愿服务中心\nAED主题校园定向赛",
    "explanation": "",
    "confidence": "high",
    "notes": "卡面仅有“答案：”，无独立解析栏。"
  },
  {
    "id": "ND-01-018",
    "sheet": "南大红会正面",
    "index": 18,
    "category": "其他",
    "kind": "short",
    "question": "18.志愿者走近特殊群体，在交流陪伴中消除隔阂，让“我”变成“我们”。请判断，该活动属于南大红会哪个中心？",
    "options": [],
    "answer": "综合事务中心\n孤独症常态化帮扶活动",
    "explanation": "",
    "confidence": "high",
    "notes": "卡面仅有“答案：”，无独立解析栏。"
  },
  {
    "id": "ND-01-019",
    "sheet": "南大红会正面",
    "index": 19,
    "category": "其他",
    "kind": "short",
    "question": "19.寒冬校园发起行动，同学整理闲置衣物，传递温暖与关怀。请判断，该活动属于南大红会哪个中心？",
    "options": [],
    "answer": "博爱志愿服务中心\n冬衣送暖活动",
    "explanation": "",
    "confidence": "high",
    "notes": "卡面仅有“答案：”，无独立解析栏。"
  },
  {
    "id": "ND-01-020",
    "sheet": "南大红会正面",
    "index": 20,
    "category": "其他",
    "kind": "short",
    "question": "20.同学收集书籍并寄语，让一本书开启新旅程，传递文字的关怀。请判断，该活动属于南大红会哪个中心？",
    "options": [],
    "answer": "综合事务中心\n图书角活动",
    "explanation": "",
    "confidence": "high",
    "notes": "卡面仅有“答案：”，无独立解析栏。"
  },
  {
    "id": "ND-01-021",
    "sheet": "南大红会正面",
    "index": 21,
    "category": "其他",
    "kind": "short",
    "question": "21.负责红会活动宣传、推文制作与新媒体运营，记录并传播志愿服务故事的是?",
    "options": [],
    "answer": "宣传与新媒体工作组",
    "explanation": "",
    "confidence": "high",
    "notes": "卡面仅有“答案：”，无独立解析栏。"
  },
  {
    "id": "ND-01-022",
    "sheet": "南大红会正面",
    "index": 22,
    "category": "其他",
    "kind": "short",
    "question": "22.负责红会文创设计、卡通形象IP设计，并开展文化传播的是?",
    "options": [],
    "answer": "文创设计工作组",
    "explanation": "",
    "confidence": "high",
    "notes": "卡面仅有“答案：”，无独立解析栏。"
  },
  {
    "id": "ND-01-023",
    "sheet": "南大红会正面",
    "index": 23,
    "category": "其他",
    "kind": "short",
    "question": "23.负责红会技术支持与平台保障，为活动提供幕后支撑的是?",
    "options": [],
    "answer": "技术支持工作组",
    "explanation": "",
    "confidence": "high",
    "notes": "卡面仅有“答案：”，无独立解析栏。"
  },
  {
    "id": "ND-01-024",
    "sheet": "南大红会正面",
    "index": 24,
    "category": "其他",
    "kind": "short",
    "question": "24.南京大学红十字会苏州分部有哪些部门?",
    "options": [],
    "answer": "苏州博爱分部；苏州综事分部；苏州生命分部",
    "explanation": "",
    "confidence": "high",
    "notes": "卡面仅有“答案：”，无独立解析栏。"
  }
];

export const QUESTION_BY_ID = Object.fromEntries(QUESTIONS.map((q) => [q.id, q]));

export const EVENT_CARDS = [
  {
    "id": "EV-001",
    "sheet": "热血事件正面",
    "index": 1,
    "name": "街头献血",
    "description": "你主动前往街头献血车完成献血",
    "effect": "获得1点爱心值",
    "trigger": "",
    "confidence": "high",
    "notes": "视觉核读确认；OCR 将‘街头献血’识别为‘街关献血’，已按卡面修正。"
  },
  {
    "id": "EV-002",
    "sheet": "热血事件正面",
    "index": 2,
    "name": "热血再出发",
    "description": "你已养成献血习惯",
    "effect": "获得1点爱心值",
    "trigger": "已参与【献血服务】者触发",
    "confidence": "high",
    "notes": "触发条件卡面原文使用【】括号，按原样保留。"
  },
  {
    "id": "EV-003",
    "sheet": "热血事件正面",
    "index": 3,
    "name": "紧急支援",
    "description": "血库告急，你第一时间响应",
    "effect": "获得1点爱心值，下回合额外行动一次",
    "trigger": "",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "EV-004",
    "sheet": "热血事件正面",
    "index": 4,
    "name": "爱心榜样",
    "description": "你获得“爱心榜样”表彰",
    "effect": "下回合额外前进两格（仅触发最终格效果）",
    "trigger": "爱心值高于20点者触发",
    "confidence": "high",
    "notes": "放大核读确认为‘两格’；OCR 误识为‘一格’，以卡面为准。"
  },
  {
    "id": "EV-005",
    "sheet": "热血事件正面",
    "index": 5,
    "name": "生命档案",
    "description": "你协助整理造血或遗体器官捐献志愿者档案",
    "effect": "获得1点爱心值",
    "trigger": "",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "EV-006",
    "sheet": "热血事件正面",
    "index": 6,
    "name": "I'm fine",
    "description": "高强度服务结束，你需要休息",
    "effect": "暂停一回合",
    "trigger": "",
    "confidence": "high",
    "notes": "卡名含英文，按原文保留。"
  },
  {
    "id": "EV-007",
    "sheet": "热血事件正面",
    "index": 7,
    "name": "家庭反对",
    "description": "家人不支持你遗体捐献，与你发生争执",
    "effect": "扣除1点爱心值",
    "trigger": "",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "EV-008",
    "sheet": "热血事件正面",
    "index": 8,
    "name": "档案丢失",
    "description": "你整理志愿档案时因操作失误而丢失",
    "effect": "扣除2点爱心值，移动到“南大红会”，不触发效果",
    "trigger": "",
    "confidence": "high",
    "notes": "卡面插画含‘代码错误’字样；按卡面正文保留。"
  },
  {
    "id": "EV-009",
    "sheet": "热血事件正面",
    "index": 9,
    "name": "生命的奇迹",
    "description": "你的造血干细胞与患者配型成功",
    "effect": "获得1点爱心值",
    "trigger": "已参与【造血服务】者触发",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "EV-010",
    "sheet": "热血事件正面",
    "index": 10,
    "name": "分享会",
    "description": "你被临时邀请分享个人志愿服务经历",
    "effect": "获得1点爱心值并暂停一回合",
    "trigger": "",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "EV-011",
    "sheet": "热血事件正面",
    "index": 11,
    "name": "神秘馈赠",
    "description": "你的热情奉献被神秘老人赏识，决定奖励你",
    "effect": "将一处“见习志愿者”升级为“正式志愿者”",
    "trigger": "",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "EV-012",
    "sheet": "热血事件正面",
    "index": 12,
    "name": "宣传大使",
    "description": "你的红十字志愿服务vlog视频获得公众赞赏",
    "effect": "获得2点爱心值",
    "trigger": "",
    "confidence": "high",
    "notes": "卡面保留英文小写‘vlog’。"
  },
  {
    "id": "EV-013",
    "sheet": "热血事件正面",
    "index": 13,
    "name": "“种子”接力",
    "description": "你协助完成跨区域造血干细胞护送任务",
    "effect": "移动到“南大红会”并触发效果",
    "trigger": "",
    "confidence": "high",
    "notes": "卡名按原文带中文引号。"
  },
  {
    "id": "EV-014",
    "sheet": "热血事件正面",
    "index": 14,
    "name": "量力而行",
    "description": "献血后你未按要求休息，起身感到一阵头晕目眩",
    "effect": "扣除1点爱心值并暂停一回合",
    "trigger": "",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "EV-015",
    "sheet": "热血事件正面",
    "index": 15,
    "name": "道心破碎",
    "description": "你在街头宣传遗体与器官捐献，但响应者寥寥",
    "effect": "暂停一回合",
    "trigger": "",
    "confidence": "high",
    "notes": "OCR 误识为‘透心破碎’，按卡面‘道心破碎’记录。"
  },
  {
    "id": "EV-016",
    "sheet": "热血事件正面",
    "index": 16,
    "name": "恶意谣言",
    "description": "活动信息遭人误解，谣言四起引起恐慌",
    "effect": "扣除1点爱心值，移动到“三献展台”并触发效果",
    "trigger": "",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "EV-017",
    "sheet": "热血事件正面",
    "index": 17,
    "name": "奉献奖",
    "description": "你获得“奉献奖”表彰",
    "effect": "获得3点爱心值",
    "trigger": "已成为全类型“正式志愿者”触发",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "EV-018",
    "sheet": "热血事件正面",
    "index": 18,
    "name": "三献全能",
    "description": "你参与过多种三献活动",
    "effect": "获得2点爱心值",
    "trigger": "已完成全类型志愿者触发",
    "confidence": "medium",
    "notes": "触发条件卡面原文为‘已完成全类型志愿者触发’，与 EV-017 的‘已成为全类型“正式志愿者”触发’措辞不同，按原文保留，未脑补补全。"
  },
  {
    "id": "EV-019",
    "sheet": "热血事件正面",
    "index": 19,
    "name": "爱心义卖",
    "description": "你组织一场“三献”主题爱心义卖",
    "effect": "获得1点爱心值",
    "trigger": "",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "EV-020",
    "sheet": "热血事件正面",
    "index": 20,
    "name": "生命的延续",
    "description": "你见证了遗体捐献仪式",
    "effect": "获得1点爱心值",
    "trigger": "已参与【捐友服务】者触发",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "EV-021",
    "sheet": "热血事件正面",
    "index": 21,
    "name": "“复苏”接力",
    "description": "你协助完成跨区域器官移植转运任务",
    "effect": "移动到“博爱之家”并触发效果",
    "trigger": "",
    "confidence": "high",
    "notes": "卡名按原文带中文引号。"
  },
  {
    "id": "EV-022",
    "sheet": "热血事件正面",
    "index": 22,
    "name": "静思期反悔",
    "description": "进入捐献“静思期”后因种种考虑而放弃捐献",
    "effect": "扣除2点爱心值并暂停一回合",
    "trigger": "",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "EV-023",
    "sheet": "热血事件正面",
    "index": 23,
    "name": "突发舆情",
    "description": "关于“三献”的不实报道，需要紧急开会商讨策略",
    "effect": "扣除1点爱心值，移动到“志愿者小屋”并触发效果",
    "trigger": "",
    "confidence": "high",
    "notes": ""
  },
  {
    "id": "EV-024",
    "sheet": "热血事件正面",
    "index": 24,
    "name": "信息泄露",
    "description": "志愿服务信息被泄露，你频繁接到电话骚扰",
    "effect": "扣除2点爱心值，移动到“博爱之家”，不触发效果",
    "trigger": "",
    "confidence": "high",
    "notes": ""
  }
];

export const EVENT_BY_ID = Object.fromEntries(EVENT_CARDS.map((c) => [c.id, c]));

export const FACILITY_CARDS = [
  {
    "id": "FA-001",
    "sheet": "设施正面",
    "index": 1,
    "name": "江苏省红十字会",
    "description": "地址：南京市鼓楼区上海路15号银城大厦8层\n职能：成立于1956年，承担备灾救灾、群众救护、无偿献血宣传、台湾事务服务及国际友好交流合作等职能，并参与造血干细胞捐献、遗体和人体器官捐献等工作",
    "effect": "",
    "trigger": "",
    "confidence": "high",
    "notes": "设施卡为信息卡，卡面未印游戏效果；站点效果见规则书“特殊格子”。"
  },
  {
    "id": "FA-002",
    "sheet": "设施正面",
    "index": 2,
    "name": "南京市红十字会",
    "description": "地址：南京市玄武区成贤街43号3号楼\n职能：成立于1913年7月22日，从事备灾救灾、应急救护培训、遗体器官捐献、无偿献血宣传等人道主义工作，下设13个区县级分会及600余个基层组织",
    "effect": "",
    "trigger": "",
    "confidence": "high",
    "notes": "设施卡为信息卡，卡面未印游戏效果；站点效果见规则书“特殊格子”。"
  },
  {
    "id": "FA-003",
    "sheet": "设施正面",
    "index": 3,
    "name": "南京大学鼓楼校区",
    "description": "地址：逸夫馆报告厅（南大红会献血周举办地）\n地址：南青格庐（南大红会常规活动举办地）",
    "effect": "",
    "trigger": "",
    "confidence": "high",
    "notes": "设施卡为信息卡，卡面未印游戏效果。"
  },
  {
    "id": "FA-004",
    "sheet": "设施正面",
    "index": 4,
    "name": "南京大学仙林校区",
    "description": "地址：敬文学生活动中心一楼多功能厅（南大红会献血周、会员大会举办地）\n地址：敬文学生活动中心三楼（南大红会工位）\n地址：仙林校区校医院（南大红会指导单位所在地）",
    "effect": "",
    "trigger": "",
    "confidence": "high",
    "notes": "设施卡为信息卡，卡面未印游戏效果。"
  },
  {
    "id": "FA-005",
    "sheet": "设施正面",
    "index": 5,
    "name": "南京大学苏州校区",
    "description": "地址：南雍楼大厅（南大红会献血周举办地）",
    "effect": "",
    "trigger": "",
    "confidence": "high",
    "notes": "设施卡为信息卡，卡面未印游戏效果。"
  },
  {
    "id": "FA-006",
    "sheet": "设施正面",
    "index": 6,
    "name": "南京市红十字遗体捐献南京大学接受站",
    "description": "地址：南京市栖霞区仙林大道163号南京大学仙林校区\n职能：规范开展遗体捐献的宣传、咨询、登记及接受工作，服务于医学教学与科研",
    "effect": "",
    "trigger": "",
    "confidence": "high",
    "notes": "设施卡为信息卡，卡面未印游戏效果。"
  },
  {
    "id": "FA-007",
    "sheet": "设施正面",
    "index": 7,
    "name": "江苏省造血干细胞捐献者资料库管理中心 中华骨髓库江苏分库",
    "description": "地址：南京市鼓楼区上海路15号银城大厦8层（江苏省红十字会）\n职能：负责造血干细胞志愿者招募登记与配型检索",
    "effect": "",
    "trigger": "",
    "confidence": "high",
    "notes": "卡名为三行排列，合并为一行；设施卡为信息卡，卡面未印游戏效果。"
  },
  {
    "id": "FA-008",
    "sheet": "设施正面",
    "index": 8,
    "name": "东南大学附属中大医院造血干细胞采集室",
    "description": "地址：南京市鼓楼区丁家桥87号（东南大学附属中大医院）\n职能：负责造血干细胞捐献者体检动员与造血干细胞采集",
    "effect": "",
    "trigger": "",
    "confidence": "high",
    "notes": "设施卡为信息卡，卡面未印游戏效果。"
  },
  {
    "id": "FA-009",
    "sheet": "设施正面",
    "index": 9,
    "name": "南京红十字血液中心",
    "description": "地址：南京市鼓楼区紫竹林3号\n职能：是南京市卫生健康委员会所属的公共卫生事业单位，承担南京市域范围内的采供血、科研、教学等职能",
    "effect": "",
    "trigger": "",
    "confidence": "high",
    "notes": "设施卡为信息卡，卡面未印游戏效果。"
  },
  {
    "id": "FA-010",
    "sheet": "设施正面",
    "index": 10,
    "name": "市血液献血车-1",
    "description": "地址：南京市秦淮区中山南路79号（悦荟广场献血屋）\n具体地点：新街口地铁站14号口出，左转至印象汇附近（南门华夏典当行门口）\n服务时间：每天10~17点",
    "effect": "",
    "trigger": "",
    "confidence": "high",
    "notes": "时间按卡面‘10~17点’保留。"
  },
  {
    "id": "FA-011",
    "sheet": "设施正面",
    "index": 11,
    "name": "市血液献血车-2",
    "description": "地址：南京市秦淮区中山南路79号（中央商场献血屋）\n具体地点：新街口地铁站14号口出，中央商场1号门前\n服务时间：每天11~18点",
    "effect": "",
    "trigger": "",
    "confidence": "high",
    "notes": "时间按卡面‘11~18点’保留。"
  },
  {
    "id": "FA-012",
    "sheet": "设施正面",
    "index": 12,
    "name": "市血液献血车-3",
    "description": "地址：南京市栖霞区学衡路5号（仙林学则路献血屋）\n具体地点：学则路地铁站2号口出，左转至苏果超市\n服务时间：每天10~18点",
    "effect": "",
    "trigger": "",
    "confidence": "high",
    "notes": "时间按卡面‘10~18点’保留。"
  },
  {
    "id": "FA-013",
    "sheet": "设施正面",
    "index": 13,
    "name": "市血液献血车-4",
    "description": "地址：南京市浦口区大桥北路48号（江北弘阳献血车）\n具体地点：毛纺厂路地铁站2A号口出，弘阳家具馆1号门对面\n服务时间：周五~日 11~19点",
    "effect": "",
    "trigger": "",
    "confidence": "high",
    "notes": "时间按卡面‘周五~日 11~19点’保留。"
  },
  {
    "id": "FA-014",
    "sheet": "设施正面",
    "index": 14,
    "name": "南京市红十字遗体捐献南京中医药大学接受站",
    "description": "地址：南京市栖霞区仙林大道138号南京中医药大学仙林校区\n职能：规范开展遗体捐献的宣传、咨询、登记及接受工作，服务于医学教学与科研",
    "effect": "",
    "trigger": "",
    "confidence": "high",
    "notes": "设施卡为信息卡，卡面未印游戏效果。"
  },
  {
    "id": "FA-015",
    "sheet": "设施正面",
    "index": 15,
    "name": "南京市红十字遗体捐献东南大学医学院接受站",
    "description": "地址：南京市鼓楼区丁家桥87号东南大学丁家桥校区\n职能：规范开展遗体捐献的宣传、咨询、登记及接受工作，服务于医学教学与科研",
    "effect": "",
    "trigger": "",
    "confidence": "high",
    "notes": "设施卡为信息卡，卡面未印游戏效果。"
  },
  {
    "id": "FA-016",
    "sheet": "设施正面",
    "index": 16,
    "name": "南京市红十字遗体捐献南京医科大学接受站",
    "description": "地址：南京市江宁区天元东路818号南京医科大学江宁校区\n职能：规范开展遗体捐献的宣传、咨询、登记及接受工作，服务于医学教学与科研",
    "effect": "",
    "trigger": "",
    "confidence": "high",
    "notes": "设施卡为信息卡，卡面未印游戏效果。"
  },
  {
    "id": "FA-017",
    "sheet": "设施正面",
    "index": 17,
    "name": "江苏省血液中心",
    "description": "地址：南京市玄武区龙蟠路179号\n职能：是江苏省卫生健康委员会直属的公益性事业单位，集采供血、输血科研、输血技术服务、输血新技术应用与推广于一体",
    "effect": "",
    "trigger": "",
    "confidence": "high",
    "notes": "设施卡为信息卡，卡面未印游戏效果。"
  },
  {
    "id": "FA-018",
    "sheet": "设施正面",
    "index": 18,
    "name": "省血液献血车-1",
    "description": "地址：南京市玄武区北京东路1号（鼓楼献血车）\n具体地点：鼓楼地铁站4A号口出，凯瑟琳广场对面\n服务时间：每天10~18点",
    "effect": "",
    "trigger": "",
    "confidence": "high",
    "notes": "时间按卡面‘10~18点’保留。"
  },
  {
    "id": "FA-019",
    "sheet": "设施正面",
    "index": 19,
    "name": "省血液献血车-2",
    "description": "地址：南京市秦淮区中山南路122号（大洋百货献血车）\n具体地点：新街口地铁站15号口出，大洋百货商场旁\n服务时间：每天10~21点",
    "effect": "",
    "trigger": "",
    "confidence": "high",
    "notes": "时间按卡面‘10~21点’保留。"
  },
  {
    "id": "FA-020",
    "sheet": "设施正面",
    "index": 20,
    "name": "省血液献血车-3",
    "description": "地址：南京市秦淮区汉中路1号（招商银行献血车）\n具体地点：新街口地铁站5号口出，招商银行旁\n服务时间：每天10~18点",
    "effect": "",
    "trigger": "",
    "confidence": "high",
    "notes": "时间按卡面‘10~18点’保留。"
  },
  {
    "id": "FA-021",
    "sheet": "设施正面",
    "index": 21,
    "name": "省血液献血车-4",
    "description": "地址：南京市玄武区珠江路389号（珠江路献血车）\n具体地点：浮桥地铁站2号口出口旁\n服务时间：每天10~18点",
    "effect": "",
    "trigger": "",
    "confidence": "high",
    "notes": "时间按卡面‘10~18点’保留。"
  },
  {
    "id": "FA-022",
    "sheet": "设施正面",
    "index": 22,
    "name": "南京市捐友办公室",
    "description": "地址：南京市秦淮区长乐路68号（南京市第一医院5号楼旁边平房）\n地址：南京市秦淮区汉中路140号南医大二号教学楼130室\n职能：接待咨询、管理遗体器官捐献志愿者系统、开展遗体器官宣传等工作",
    "effect": "",
    "trigger": "",
    "confidence": "high",
    "notes": "卡面名称无引号，按原样记录。"
  },
  {
    "id": "FA-023",
    "sheet": "设施正面",
    "index": 23,
    "name": "南京市捐友纪念林",
    "description": "地址：南京市雨花台区大周路202号（西天寺墓园）\n职能：缅怀纪念遗体器官捐献志愿者，举办“南京市遗体器官捐献者纪念日”活动",
    "effect": "",
    "trigger": "",
    "confidence": "high",
    "notes": "设施卡为信息卡，卡面未印游戏效果。"
  },
  {
    "id": "FA-024",
    "sheet": "设施正面",
    "index": 24,
    "name": "南京红十字眼库",
    "description": "地址：南京市秦淮区长乐路68号（南京市第一医院）\n职能：开展眼组织获取、保存、分派以及移植、教学和科研工作，为广大角膜（眼球）捐献者提供全方位服务",
    "effect": "",
    "trigger": "",
    "confidence": "high",
    "notes": "设施卡为信息卡，卡面未印游戏效果。"
  }
];

export const FACILITY_BY_ID = Object.fromEntries(FACILITY_CARDS.map((c) => [c.id, c]));

export const GROUP_COLOR = {
  "无偿献血": "#e8607a",
  "造血干细胞捐献": "#8fd18a",
  "遗体与器官捐献": "#8ed3e8",
};
