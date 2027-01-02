# 文档导航

本目录保存持续有效的产品、架构、接口、运维与开发指南。新增文档使用 kebab-case，规则见 [文件与命名约定](NAMING.md)。日期性的审计、评审和验证记录放 `reports/`，不要混放在这里。同一条规则只在一处完整表述，其他文档用相对链接指向它。

## 持续维护的指南

**运行与架构**

- [运行与复现](GETTING_STARTED.md)：离线测试、界面预览、完整业务环境。
- [代码架构](ARCHITECTURE.md)：模块、依赖、数据与权限边界。
- [安全巡检](SECURITY_INSPECTION.md)：危险代码门禁、依赖公告与人工审查边界。
- [正式数据连接](PRODUCTION_DATA.md)：活动、献血车与独立存储表的现行说明。
- [页面与 API](API.md)：主要接口与会话/权限边界。
- [前端设计系统](FRONTEND_DESIGN.md)：组件、动效和数据图表约定。
- [活动报名设计](ACTIVITY_BOOKING_DESIGN.md)：报名与周历的场景规范。
- [首页主视觉](HOME_SHOWCASE.md)：五专题轮播与品牌光场。
- [页面截图](SCREENSHOTS.md)：线上实况视图与本地合成截图的来源、边界和复现方法。
- [首页 P01 / P02](HOME_EDITORIAL_P01_P02.md)：分层纸艺主视觉、服务栏目与参与说明。
- [活动目录 P03](DISCOVERY_LAYOUT_P03.md)：稀疏数据布局、页脚空白根因与验收测量。
- [页面艺术 P00](PAGE_ART_DIRECTION_P00.md)：分栏页面艺术系统的设计比较与后续轮次。
- [内容投稿附件](SUBMISSION_ATTACHMENTS.md)：投稿附件表契约、生命周期与应用；含 v3.1 三级部门存储归位（`/{部门}/{活动名}/{活动名}-照片/`）与 Box 资料库令牌接入。
- [任务与技能](TASKS_AND_SKILLS.md)：任务发布（技能要求）/ 申领管理员审核 / 技能认证（下拉 + 软件多选）的表结构与接口契约。
- [审核工作流运维手册](REVIEW_WORKFLOW_MANUAL.md)：多级审核链、退回规则、发布门禁、宣传展示半自动导入与 FAQ。
- [开发约定](DEVELOPMENT.md)：模块命名、代码风格与变更流程。

**验证与运维**

- [测试指南](TESTING.md)：测试套件与真实系统冒烟边界。
- [部署与回滚](OPERATIONS.md)：发布流程、CI/CD、验证与故障处理。
- [main 15 分钟同步](MAIN_SYNC_AUTOMATION.md)：CI 暂停后每 15 分钟从 main 全量同步部署。
- [线上部署现状](PRODUCTION_BASELINE.md)：运行拓扑、核对方式与数据边界。
- [NJUTable 空表清理与日志保留](NJUTABLE_HYGIENE.md)：60 天 TTL、默认预览、显式确认与 systemd timer。
- [发布准备](RELEASE_READINESS.md)：开源分发与发布前自查表。

**业务模块**

- [志愿活动流程](WORKFLOW.md)：试点流程与正式数据迁移条件。
- [持续排班与分批处理](CONTINUOUS_SCHEDULES.md)：自动排班入口、名额同步、分批时长与生产验收边界。
- [早安晚安](MORNING.md)：同行名片、审核、留言、举报与生产配置。
- [页面加载与数据刷新](PAGE_LOADING_PERFORMANCE.md)：缓存范围与刷新时效。
- [读缓存与后台队列](CACHE_AND_QUEUE.md)：按表失效、持久化任务队列与未采用的方案。
- [工程性能审查](../reports/ENGINEERING_PERFORMANCE_AUDIT_2026-11-22.md)：2026-11-22 的开发完整性、写队列、分页读取与优化顺序。
- [大型公开服务平台综合评审](../reports/PUBLIC_SERVICE_PLATFORM_REVIEW_2026-11-22.md)：前后端、安全、性能、可用性与运维的专家评估及改造路线。
- [读写一致性专项巡检](../reports/CONSISTENCY_READ_WRITE_AUDIT_2026-11-23.md)：2026-11-23 的补录、审批、派生文件与缓存读写边界审查。
- [二级报销审核](REIMBURSEMENT_WORKFLOW_API.md)：本地两级审核、权限、退回和用户端对接约定。

**管理端与设计**

- [管理端板块](ADMIN_PLATFORM.md)：控制台七个板块、权限与旧链接兼容。
- [管理端契约手册](console-functions-contracts.md)：全部模块的按钮 × 接口 × 底层逻辑与状态机契约（8 册分册索引）、已解决事故复盘与 AI 防回归守则。
- [管理端潜在缺陷审计（2027-01-02）](../reports/CONSOLE-POTENTIAL-BUGS-AUDIT-2027-01-02.md)：分级问题导读、症状速查矩阵、修复路线图与明细证据库。
- [设计系统](../DESIGN.md)：美术方向、样式归属、尺度与字体。
- [红格格片头与三维模型](honggege-assets.md)提供成片、角色姿势、连续动作和北大楼场景的下载入口。

**协作**

- [共建团队](../CONTRIBUTORS.md)：完整协作者名单、贡献署名与维护方式。
- [贡献](../CONTRIBUTING.md) · [安全](../SECURITY.md) · [协作](../CODE_OF_CONDUCT.md)。
- [项目治理](../GOVERNANCE.md) · [支持与交流](../SUPPORT.md) · [建设方向](../ROADMAP.md)。
- [许可与资源](LICENSING.md) · [页面截图](SCREENSHOTS.md) · [可访问性声明](../ACCESSIBILITY.md)。

## 模块说明

[后端](../lib/README.md) · [前端](../public/README.md) · [脚本](../scripts/README.md) · [测试](../tests/README.md) · [历史报告](../reports/README.md)。

## 专项设计

| 文档 | 用途 |
| --- | --- |
| [MATERIALS_MODULE](../MATERIALS_MODULE.md) | 物资映射与状态机 |
| [LOGIN_REGISTRATION_FLOW](../LOGIN_REGISTRATION_FLOW.md) | 登录注册流程设计 |
| [VOLUNTEER_PROFILE_MAPPING](../VOLUNTEER_PROFILE_MAPPING.md) | 资料映射约束与专项实现 |

## 历史归档

2026-09 阶段的底表快照、整改方案与工作清单已归档，仅供追溯，其中的结论需结合当前代码核对：

| 文档 | 用途 |
| --- | --- |
| [PLATFORM_ARCHITECTURE](../reports/archive/PLATFORM_ARCHITECTURE.md) | 2026-09 底表连通说明 |
| [PROJECT_WORKLIST](../reports/archive/PROJECT_WORKLIST_2026-09-19.md) | 2026-09-19 工作清单 |
| [MATERIALS_GAP_ANALYSIS](../reports/archive/MATERIALS_GAP_ANALYSIS.md) | 物资模块历史缺口 |
| [DEVELOPMENT_PLAN](../reports/archive/DEVELOPMENT_PLAN.md) | 阶段建设计划 |
| [REMEDIATION_DESIGN_PLAN](../reports/archive/REMEDIATION_DESIGN_PLAN.md) | 历史整改设计 |
| [OUTREACH_COMMUNITY_DEVELOPMENT_PLAN](../reports/archive/OUTREACH_COMMUNITY_DEVELOPMENT_PLAN.md) | 宣传和温暖连接方案 |

新增日期性证据放 `reports/`；长期有效的操作说明放 `docs/`。修改指南时同步验证命令和本地链接。

## 物资本地开发

- [物资管理](MATERIALS_MANAGEMENT.md)：隔离预览、库存与借还流程。
- [物资服务路线](MATERIAL_SERVICES_ROADMAP.md)：借用、归还、报销与场地入口。
