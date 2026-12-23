/* global document */
import loadBoaiPage from './app/portal/pages/boai.js'
const app=loadBoaiPage()
document.body.append(app.node)
