import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '../../..')
const require = createRequire(import.meta.url)
const { JSDOM } = require(path.join(repoRoot, 'web/node_modules/jsdom'))

const bridgeRs = fs.readFileSync(
  path.join(__dirname, '../src-tauri/src/bridge.rs'),
  'utf8'
)
const match = bridgeRs.match(/const INIT_BRIDGE_TEMPLATE: &str = r#"([\s\S]*?)"#;/)
assert.ok(match, 'INIT_BRIDGE_TEMPLATE must exist in bridge.rs')

const injectedScript = match[1]
  .replace('__HOME_ORIGIN__', JSON.stringify('https://mw.vistalineglobal.com'))
  .replace('__DEV_MODE__', 'false')

function createWindow(html = '<input id="inp" value="hello world" /><div id="app">plain text</div>') {
  const dom = new JSDOM(`<!doctype html><html><body>${html}</body></html>`, {
    url: 'https://mw.vistalineglobal.com/workspace',
    runScripts: 'outside-only',
  })
  const win = dom.window
  const invoked = []
  let clipboardBuffer = 'CLIPBOARD_TEXT'

  win.__TAURI_INTERNALS__ = {
    invoke: async (cmd, args) => {
      invoked.push({ cmd, args })
      if (cmd === 'read_clipboard_text') return clipboardBuffer
      if (cmd === 'write_clipboard_text') {
        clipboardBuffer = args.text
        return undefined
      }
      return undefined
    },
  }

  win.eval(injectedScript)
  win.document.dispatchEvent(new win.Event('DOMContentLoaded'))

  return {
    win,
    invoked,
    getClipboard: () => clipboardBuffer,
    setClipboard: (v) => {
      clipboardBuffer = v
    },
  }
}

function openMenuOn(win, target) {
  target.dispatchEvent(
    new win.MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 40,
      clientY: 40,
    })
  )
  const host = win.document.getElementById('mowan-desktop-ctx-host')
  assert.ok(host && host.shadowRoot, 'context menu host should be mounted')
  return Array.from(host.shadowRoot.querySelectorAll('button.item'))
}

function clickMenuButton(win, btn) {
  const md = new win.MouseEvent('mousedown', {
    bubbles: true,
    composed: true,
    cancelable: true,
  })
  btn.dispatchEvent(md)
  assert.equal(md.defaultPrevented, true, 'mousedown on menu item must preventDefault to keep focus')
  assert.equal(btn.isConnected, true, 'menu item must stay connected after mousedown')
  btn.dispatchEvent(new win.MouseEvent('mouseup', { bubbles: true, composed: true, cancelable: true }))
  btn.dispatchEvent(new win.MouseEvent('click', { bubbles: true, composed: true, cancelable: true }))
}

async function flushMicrotasks() {
  await new Promise((r) => setTimeout(r, 10))
}

// Test 1: Blank area context menu -> "回到首页" triggers navigation IPC
{
  const { win, invoked } = createWindow()
  const btns = openMenuOn(win, win.document.body)
  const homeBtn = btns.find((b) => b.textContent === '回到首页')
  assert.ok(homeBtn, '回到首页 button should exist')
  clickMenuButton(win, homeBtn)
  await flushMicrotasks()
  assert.ok(
    invoked.some((entry) => entry.cmd === 'navigate_internal_path' && entry.args.path === '/'),
    'clicking 回到首页 must invoke navigate_internal_path'
  )
}

// Test 2: Clicking outside menu closes it
{
  const { win } = createWindow()
  const btns = openMenuOn(win, win.document.body)
  assert.ok(btns.length > 0)
  win.document.body.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true, composed: true }))
  const host = win.document.getElementById('mowan-desktop-ctx-host')
  assert.equal(host.shadowRoot.querySelectorAll('button.item').length, 0, 'outside mousedown must close menu')
}

// Test 3: Editable input -> Copy, Cut, Paste, Select All all work and fire input events
{
  const { win, getClipboard, setClipboard } = createWindow()
  const inp = win.document.getElementById('inp')
  let inputEvents = 0
  inp.addEventListener('input', () => {
    inputEvents += 1
  })

  // Copy "world"
  inp.focus()
  inp.setSelectionRange(6, 11)
  let btns = openMenuOn(win, inp)
  assert.deepEqual(
    btns.map((b) => b.textContent),
    ['剪切', '复制', '粘贴', '全选']
  )
  clickMenuButton(win, btns.find((b) => b.textContent === '复制'))
  await flushMicrotasks()
  assert.equal(getClipboard(), 'world', '复制 should write selected input text to native clipboard')

  // Cut "hello"
  inp.setSelectionRange(0, 5)
  btns = openMenuOn(win, inp)
  clickMenuButton(win, btns.find((b) => b.textContent === '剪切'))
  await flushMicrotasks()
  assert.equal(getClipboard(), 'hello', '剪切 should copy selected text')
  assert.equal(inp.value, ' world', '剪切 should remove selected text from input')
  assert.ok(inputEvents >= 1, '剪切 must emit input event for React controlled inputs')

  // Paste "MOWAN" at index 0
  setClipboard('MOWAN')
  inp.setSelectionRange(0, 0)
  btns = openMenuOn(win, inp)
  clickMenuButton(win, btns.find((b) => b.textContent === '粘贴'))
  await flushMicrotasks()
  assert.equal(inp.value, 'MOWAN world', '粘贴 should insert clipboard text at cursor')

  // Select All
  btns = openMenuOn(win, inp)
  clickMenuButton(win, btns.find((b) => b.textContent === '全选'))
  assert.equal(inp.selectionStart, 0)
  assert.equal(inp.selectionEnd, inp.value.length)
}

// Test 4: Download toast "打开文件" and "所在文件夹" invoke expected IPC commands
{
  const { win, invoked } = createWindow()
  const samplePath = 'C:\\Users\\demo\\Downloads\\chat-image-1 (2).png'
  win.__MOWAN_DESKTOP_UI__.showDownloadToast({
    filename: 'chat-image-1 (2).png',
    path: samplePath,
    success: true,
  })
  const toastHost = win.document.getElementById('mowan-desktop-toast-host')
  assert.ok(toastHost && toastHost.shadowRoot, 'toast host should exist')
  const openBtn = Array.from(toastHost.shadowRoot.querySelectorAll('button.btn')).find(
    (b) => b.textContent === '打开文件'
  )
  assert.ok(openBtn, '打开文件 button should exist')
  openBtn.dispatchEvent(new win.MouseEvent('click', { bubbles: true, composed: true, cancelable: true }))
  await flushMicrotasks()
  assert.ok(
    invoked.some((entry) => entry.cmd === 'open_downloaded_file' && entry.args.path === samplePath),
    'clicking 打开文件 must invoke open_downloaded_file'
  )

  win.__MOWAN_DESKTOP_UI__.showDownloadToast({
    filename: 'chat-image-1 (2).png',
    path: samplePath,
    success: true,
  })
  const revealBtn = Array.from(toastHost.shadowRoot.querySelectorAll('button.btn')).find(
    (b) => b.textContent === '所在文件夹'
  )
  assert.ok(revealBtn, '所在文件夹 button should exist')
  revealBtn.dispatchEvent(new win.MouseEvent('click', { bubbles: true, composed: true, cancelable: true }))
  await flushMicrotasks()
  assert.ok(
    invoked.some((entry) => entry.cmd === 'reveal_downloaded_file' && entry.args.path === samplePath),
    'clicking 所在文件夹 must invoke reveal_downloaded_file'
  )
}

console.log('ALL DESKTOP UI TESTS PASSED (4/4 suites)')
