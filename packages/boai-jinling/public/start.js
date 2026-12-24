/* global document */
import { request } from './app/core/api.js'
import { enabled, reportTiming } from './app/core/telemetry.js'
import { observePageResources, timeBrowserPhase } from './app/platform/telemetry.js'

if (enabled) observePageResources()
const phase = (name, task) => enabled ? timeBrowserPhase('/games/boai', name, task) : task()
const { default: loadBoaiPage } = await phase('module', () => import('./app/portal/pages/boai.js'))
const app = await phase('render', () => loadBoaiPage({ request, reportTiming }))
await phase('paint', () => document.body.append(app.node))
