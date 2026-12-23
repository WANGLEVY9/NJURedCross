// Run the standalone game's deterministic checks in the platform's Node suite.
// No browser installation, game build or network is needed for these checks.
import '../packages/avalon-action/tests/avalon-engine.test.mjs';
import '../packages/avalon-action/tests/avalon-regression.test.mjs';
import '../packages/avalon-action/tests/porcelain.test.mjs';
