use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State, WebviewWindow};

use crate::config::{
    current_os_name, is_trusted_bridge_caller, parse_http_url, DesktopConfig,
};
use crate::download::{open_recent_download, reveal_recent_download, save_base64_file_dialog};
use crate::navigation::{navigate_main_to_path, open_launcher_or_offline, open_url_in_system};
use crate::updater::{check_for_updates, UpdateCheckResult};
use crate::window::apply_window_theme;

const INIT_BRIDGE_TEMPLATE: &str = r#"
(function () {
  if (window.__MOWAN_BRIDGE_INITIALIZED__) return;
  window.__MOWAN_BRIDGE_INITIALIZED__ = true;

  const HOME_ORIGIN = __HOME_ORIGIN__;
  const DEV_MODE = __DEV_MODE__;
  const CTX_HOST_ID = 'mowan-desktop-ctx-host';

  function invokeTauri(cmd, args) {
    if (
      window.__TAURI_INTERNALS__ &&
      typeof window.__TAURI_INTERNALS__.invoke === 'function'
    ) {
      return window.__TAURI_INTERNALS__.invoke(cmd, args || {});
    }
    if (
      window.__TAURI__ &&
      window.__TAURI__.core &&
      typeof window.__TAURI__.core.invoke === 'function'
    ) {
      return window.__TAURI__.core.invoke(cmd, args || {});
    }
    return Promise.reject(new Error('Tauri IPC runtime is unavailable'));
  }

  function isLocalShell() {
    return (
      window.location.protocol === 'tauri:' ||
      window.location.hostname === 'tauri.localhost'
    );
  }

  function isExternalOAuthPage() {
    if (isLocalShell()) return false;
    if (
      window.location.protocol !== 'http:' &&
      window.location.protocol !== 'https:'
    ) {
      return false;
    }
    return window.location.origin !== HOME_ORIGIN;
  }

  let cachedClientInfo = null;
  let lastSyncedTheme = null;

  function syncThemeNow(theme) {
    const normalized = theme === 'dark' ? 'dark' : 'light';
    if (normalized === lastSyncedTheme) {
      return Promise.resolve();
    }
    lastSyncedTheme = normalized;
    if (isExternalOAuthPage()) {
      return Promise.resolve();
    }
    return invokeTauri('sync_window_theme', { theme: normalized }).catch(
      function () {}
    );
  }

  window.__MOWAN_BRIDGE__ = {
    getClientInfo: async function () {
      if (cachedClientInfo) return cachedClientInfo;
      const runtime = await invokeTauri('get_desktop_runtime');
      cachedClientInfo = {
        platform: 'desktop',
        os: runtime.os || 'unknown',
        version: runtime.version || '0.0.0',
        channel: 'desktop-tauri',
      };
      return cachedClientInfo;
    },
    syncTheme: function (theme) {
      return syncThemeNow(theme);
    },
    openExternalUrl: function (url) {
      return invokeTauri('open_external_url', { url: url });
    },
    saveBase64File: function (payload) {
      return invokeTauri('save_base64_file', { payload: payload });
    },
    checkForUpdates: function () {
      return invokeTauri('check_desktop_update', { interactive: false });
    },
    navigateInternalPath: function (path) {
      return invokeTauri('navigate_internal_path', { path: path });
    },
  };

  function detectDocumentTheme() {
    const root = document.documentElement;
    if (root && root.classList.contains('dark')) return 'dark';
    if (root && root.classList.contains('light')) return 'light';
    return window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }

  function createShadowHost(id) {
    let host = document.getElementById(id);
    if (host && host.shadowRoot) return host.shadowRoot;
    host = document.createElement('div');
    host.id = id;
    host.style.all = 'initial';
    host.style.position = 'fixed';
    host.style.zIndex = '2147483646';
    host.style.pointerEvents = 'none';
    host.style.inset = '0';
    (document.body || document.documentElement).appendChild(host);
    return host.attachShadow({ mode: 'open' });
  }

  async function writeClipboardText(text) {
    if (typeof text !== 'string' || text.length === 0) return false;
    if (!isExternalOAuthPage()) {
      try {
        await invokeTauri('write_clipboard_text', { text: text });
        return true;
      } catch (_) {}
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_) {}
    }
    try {
      return document.execCommand('copy');
    } catch (_) {
      return false;
    }
  }

  async function readClipboardText() {
    if (!isExternalOAuthPage()) {
      try {
        const text = await invokeTauri('read_clipboard_text');
        if (typeof text === 'string') return text;
      } catch (_) {}
    }
    if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
      try {
        const text = await navigator.clipboard.readText();
        if (typeof text === 'string') return text;
      } catch (_) {}
    }
    return null;
  }

  function isTextControl(target) {
    if (!target || !(target instanceof Element)) return false;
    const tag = target.tagName;
    if (tag === 'TEXTAREA') {
      return !target.readOnly && !target.disabled;
    }
    if (tag === 'INPUT') {
      if (target.readOnly || target.disabled) return false;
      const type = (target.type || 'text').toLowerCase();
      return !['button', 'submit', 'reset', 'checkbox', 'radio', 'file', 'image', 'range', 'color'].includes(type);
    }
    return false;
  }

  function isEditableElement(target) {
    if (!target || !(target instanceof Element)) return false;
    if (isTextControl(target)) return true;
    return Boolean(target.isContentEditable);
  }

  function getSelectedTextForTarget(target) {
    if (isTextControl(target)) {
      const start = typeof target.selectionStart === 'number' ? target.selectionStart : 0;
      const end = typeof target.selectionEnd === 'number' ? target.selectionEnd : 0;
      if (end > start) {
        return String(target.value || '').slice(start, end);
      }
    }
    return (window.getSelection && window.getSelection().toString()) || '';
  }

  function replaceTextControlSelection(control, replacement) {
    const value = String(control.value || '');
    const start = typeof control.selectionStart === 'number' ? control.selectionStart : value.length;
    const end = typeof control.selectionEnd === 'number' ? control.selectionEnd : value.length;
    const nextValue = value.slice(0, start) + replacement + value.slice(end);
    const nextCursor = start + replacement.length;

    const proto =
      control.tagName === 'TEXTAREA'
        ? window.HTMLTextAreaElement && window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement && window.HTMLInputElement.prototype;
    const descriptor = proto && Object.getOwnPropertyDescriptor(proto, 'value');
    if (descriptor && typeof descriptor.set === 'function') {
      descriptor.set.call(control, nextValue);
    } else {
      control.value = nextValue;
    }

    try {
      control.setSelectionRange(nextCursor, nextCursor);
    } catch (_) {}

    control.dispatchEvent(new Event('input', { bubbles: true }));
    control.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function insertTextIntoEditable(target, text) {
    if (!target || typeof text !== 'string') return;
    try {
      target.focus();
    } catch (_) {}

    if (isTextControl(target)) {
      let inserted = false;
      try {
        const before = target.value;
        inserted =
          typeof document.execCommand === 'function' &&
          document.execCommand('insertText', false, text) &&
          (text.length === 0 || target.value !== before);
      } catch (_) {
        inserted = false;
      }
      if (!inserted) {
        replaceTextControlSelection(target, text);
      }
      return;
    }

    if (target.isContentEditable) {
      try {
        if (typeof document.execCommand === 'function' && document.execCommand('insertText', false, text)) {
          return;
        }
      } catch (_) {}
      const sel = window.getSelection && window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        range.deleteContents();
        const node = document.createTextNode(text);
        range.insertNode(node);
        range.setStartAfter(node);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        target.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
  }

  function deleteSelectionFromEditable(target) {
    if (!target) return;
    try {
      target.focus();
    } catch (_) {}

    if (isTextControl(target)) {
      const before = target.value;
      let removed = false;
      try {
        removed =
          typeof document.execCommand === 'function' &&
          document.execCommand('delete') &&
          target.value !== before;
      } catch (_) {
        removed = false;
      }
      if (!removed) {
        replaceTextControlSelection(target, '');
      }
      return;
    }

    if (target.isContentEditable) {
      try {
        if (typeof document.execCommand === 'function' && document.execCommand('delete')) {
          return;
        }
      } catch (_) {}
      const sel = window.getSelection && window.getSelection();
      if (sel && sel.rangeCount > 0) {
        sel.getRangeAt(0).deleteContents();
        target.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
  }

  function selectAllInContext(target) {
    if (isTextControl(target)) {
      try {
        target.focus();
        target.select();
        return;
      } catch (_) {}
    }
    if (target && target.isContentEditable) {
      try {
        target.focus();
        const range = document.createRange();
        range.selectNodeContents(target);
        const sel = window.getSelection && window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(range);
          return;
        }
      } catch (_) {}
    }
    try {
      document.execCommand('selectAll');
    } catch (_) {}
  }

  // 1) Floating "Return to Mowan AI" pill when completing in-app OAuth on a third-party host.
  function mountExternalReturnBar() {
    if (!isExternalOAuthPage()) return;
    if (document.getElementById('mowan-desktop-return-host')) return;
    const shadow = createShadowHost('mowan-desktop-return-host');
    shadow.innerHTML =
      '<style>' +
      '.bar{position:fixed;top:14px;right:16px;pointer-events:auto;display:flex;align-items:center;gap:8px;padding:7px 14px;border-radius:999px;background:rgba(15,23,42,0.88);color:#f8fafc;border:1px solid rgba(255,255,255,0.16);box-shadow:0 10px 28px rgba(0,0,0,0.28);backdrop-filter:blur(10px);font:500 13px/1 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;cursor:pointer;transition:transform .12s ease,background .15s ease;}' +
      '.bar:hover{background:rgba(15,23,42,0.96);transform:translateY(-1px);}' +
      '</style>' +
      '<button type="button" class="bar" id="mowan-back-btn">← 返回 魔丸AI</button>';
    const btn = shadow.getElementById('mowan-back-btn');
    if (btn) {
      btn.addEventListener('click', function () {
        window.location.assign(HOME_ORIGIN + '/');
      });
    }
  }

  // 2) Download completion toast with "Open file" and "Show in folder" actions.
  let toastTimer = null;
  function showDownloadToast(payload) {
    if (!payload || isExternalOAuthPage()) return;
    const shadow = createShadowHost('mowan-desktop-toast-host');
    const isDark = detectDocumentTheme() === 'dark';
    const bg = isDark ? 'rgba(20,24,33,0.95)' : 'rgba(255,255,255,0.96)';
    const fg = isDark ? '#f8fafc' : '#0f172a';
    const muted = isDark ? '#94a3b8' : '#64748b';
    const border = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.1)';
    const btnBg = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.06)';
    const btnHover = isDark ? 'rgba(255,255,255,0.16)' : 'rgba(15,23,42,0.12)';

    shadow.innerHTML =
      '<style>' +
      '.toast{position:fixed;right:20px;bottom:20px;width:320px;max-width:calc(100vw - 40px);pointer-events:auto;background:' + bg + ';color:' + fg + ';border:1px solid ' + border + ';border-radius:14px;padding:14px 16px;box-shadow:0 16px 40px rgba(0,0,0,0.22);backdrop-filter:blur(12px);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;}' +
      '.head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:13px;font-weight:600;}' +
      '.name{margin-top:6px;font-size:12px;color:' + muted + ';word-break:break-all;}' +
      '.actions{margin-top:12px;display:flex;gap:8px;}' +
      '.btn{flex:1;border:none;border-radius:8px;padding:7px 10px;font-size:12px;font-weight:500;background:' + btnBg + ';color:' + fg + ';cursor:pointer;}' +
      '.btn:hover{background:' + btnHover + ';}' +
      '.close{border:none;background:transparent;color:' + muted + ';cursor:pointer;font-size:15px;line-height:1;padding:2px 4px;}' +
      '</style>' +
      '<div class="toast" id="toast-card">' +
      '<div class="head"><span id="toast-title"></span><button type="button" class="close" id="toast-close">×</button></div>' +
      '<div class="name" id="toast-name"></div>' +
      '<div class="actions" id="toast-actions"></div>' +
      '</div>';

    const titleEl = shadow.getElementById('toast-title');
    const nameEl = shadow.getElementById('toast-name');
    const actionsEl = shadow.getElementById('toast-actions');
    const closeBtn = shadow.getElementById('toast-close');
    const cardEl = shadow.getElementById('toast-card');

    if (titleEl) titleEl.textContent = payload.success ? '下载已完成' : '下载失败';
    if (nameEl) nameEl.textContent = payload.filename || '';

    function dismiss() {
      if (toastTimer) {
        clearTimeout(toastTimer);
        toastTimer = null;
      }
      shadow.innerHTML = '';
    }

    if (closeBtn) closeBtn.addEventListener('click', dismiss);

    if (payload.success && payload.path && actionsEl) {
      function showToastError(err) {
        if (titleEl) titleEl.textContent = '操作失败';
        if (nameEl) {
          nameEl.textContent =
            (err && err.message) || (typeof err === 'string' ? err : '无法执行该操作');
        }
        armTimer();
      }

      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'btn';
      openBtn.textContent = '打开文件';
      openBtn.addEventListener('mousedown', function (ev) {
        ev.stopPropagation();
      });
      openBtn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        invokeTauri('open_downloaded_file', { path: payload.path })
          .then(dismiss)
          .catch(showToastError);
      });

      const revealBtn = document.createElement('button');
      revealBtn.type = 'button';
      revealBtn.className = 'btn';
      revealBtn.textContent = '所在文件夹';
      revealBtn.addEventListener('mousedown', function (ev) {
        ev.stopPropagation();
      });
      revealBtn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        invokeTauri('reveal_downloaded_file', { path: payload.path })
          .then(dismiss)
          .catch(showToastError);
      });

      actionsEl.appendChild(openBtn);
      actionsEl.appendChild(revealBtn);
    } else if (actionsEl) {
      actionsEl.remove();
    }

    function armTimer() {
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(dismiss, 6000);
    }

    if (cardEl) {
      cardEl.addEventListener('mouseenter', function () {
        if (toastTimer) {
          clearTimeout(toastTimer);
          toastTimer = null;
        }
      });
      cardEl.addEventListener('mouseleave', armTimer);
    }
    armTimer();
  }

  window.__MOWAN_DESKTOP_UI__ = {
    showDownloadToast: showDownloadToast,
  };

  // 3) Offline banner during runtime network loss.
  function updateOfflineBanner(isOffline) {
    if (isLocalShell()) return;
    const hostId = 'mowan-desktop-offline-host';
    if (!isOffline) {
      const existing = document.getElementById(hostId);
      if (existing) existing.remove();
      return;
    }
    const shadow = createShadowHost(hostId);
    shadow.innerHTML =
      '<style>' +
      '.banner{position:fixed;top:12px;left:50%;transform:translateX(-50%);pointer-events:auto;display:flex;align-items:center;gap:10px;padding:8px 14px;border-radius:999px;background:rgba(185,28,28,0.94);color:#fff;box-shadow:0 10px 28px rgba(0,0,0,0.28);font:500 13px/1.2 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;}' +
      '.btn{border:none;border-radius:999px;padding:4px 10px;background:rgba(255,255,255,0.2);color:#fff;cursor:pointer;font-size:12px;}' +
      '.btn:hover{background:rgba(255,255,255,0.3);}' +
      '</style>' +
      '<div class="banner"><span>网络连接已断开</span><button type="button" class="btn" id="mowan-reconnect-btn">重新连接</button></div>';
    const btn = shadow.getElementById('mowan-reconnect-btn');
    if (btn) {
      btn.addEventListener('click', function () {
        invokeTauri('open_offline_page', { reason: '检测到当前网络已断开' }).catch(
          function () {
            window.location.reload();
          }
        );
      });
    }
  }

  // 4) Clean desktop context menu & keyboard guard (release mode).
  function isEventInsideContextMenu(event) {
    const host = document.getElementById(CTX_HOST_ID);
    if (!host) return false;
    if (typeof event.composedPath === 'function') {
      const path = event.composedPath();
      if (path && path.includes(host)) return true;
    }
    return event.target === host || host.contains(event.target);
  }

  function installDesktopContextMenu() {
    if (DEV_MODE || isLocalShell()) return;
    let activeShadow = null;

    function closeMenu() {
      if (activeShadow) {
        activeShadow.innerHTML = '';
        activeShadow = null;
      }
    }

    document.addEventListener(
      'mousedown',
      function (event) {
        if (!isEventInsideContextMenu(event)) {
          closeMenu();
        }
      },
      true
    );
    document.addEventListener(
      'keydown',
      function (event) {
        if (event.key === 'Escape') {
          closeMenu();
        }
      },
      true
    );
    document.addEventListener('scroll', closeMenu, true);
    window.addEventListener('blur', closeMenu);
    window.addEventListener('resize', closeMenu);

    document.addEventListener('contextmenu', function (event) {
      if (event.defaultPrevented) return;
      event.preventDefault();

      const target = event.target instanceof Element ? event.target : null;
      const editable = isEditableElement(target);
      const selectedText = getSelectedTextForTarget(target);
      const hasSelection = selectedText.length > 0;

      const items = [];
      if (editable) {
        if (hasSelection) {
          items.push({
            label: '剪切',
            run: function () {
              void writeClipboardText(selectedText).then(function () {
                deleteSelectionFromEditable(target);
              });
            },
          });
          items.push({
            label: '复制',
            run: function () {
              void writeClipboardText(selectedText);
            },
          });
        }
        items.push({
          label: '粘贴',
          run: function () {
            void readClipboardText().then(function (text) {
              if (typeof text === 'string' && text.length > 0) {
                insertTextIntoEditable(target, text);
              } else {
                try {
                  target.focus();
                  document.execCommand('paste');
                } catch (_) {}
              }
            });
          },
        });
        items.push({
          label: '全选',
          run: function () {
            selectAllInContext(target);
          },
        });
      } else if (hasSelection) {
        items.push({
          label: '复制',
          run: function () {
            void writeClipboardText(selectedText);
          },
        });
        items.push({
          label: '全选',
          run: function () {
            selectAllInContext(target);
          },
        });
        items.push({ separator: true });
        items.push({
          label: '刷新页面',
          run: function () {
            window.location.reload();
          },
        });
      } else {
        if (window.history.length > 1) {
          items.push({
            label: '返回上一页',
            run: function () {
              window.history.back();
            },
          });
        }
        items.push({
          label: '刷新页面',
          run: function () {
            window.location.reload();
          },
        });
        items.push({
          label: '回到首页',
          run: function () {
            if (isExternalOAuthPage()) {
              window.location.assign(HOME_ORIGIN + '/');
            } else {
              invokeTauri('navigate_internal_path', { path: '/' }).catch(
                function () {
                  if (window.__MOWAN_BRIDGE_ROUTER_BOUND__) {
                    window.dispatchEvent(
                      new CustomEvent('mowan:native-navigate', {
                        detail: { path: '/' },
                      })
                    );
                  } else {
                    window.location.assign('/');
                  }
                }
              );
            }
          },
        });
      }

      const shadow = createShadowHost(CTX_HOST_ID);
      activeShadow = shadow;
      const isDark = detectDocumentTheme() === 'dark';
      const bg = isDark ? 'rgba(22,26,35,0.96)' : 'rgba(255,255,255,0.98)';
      const fg = isDark ? '#f8fafc' : '#0f172a';
      const border = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.1)';
      const hover = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.06)';
      const sep = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.08)';

      const menuWidth = 156;
      const estHeight = items.length * 34 + 12;
      const left = Math.min(event.clientX, Math.max(8, window.innerWidth - menuWidth - 8));
      const top = Math.min(event.clientY, Math.max(8, window.innerHeight - estHeight - 8));

      shadow.innerHTML =
        '<style>' +
        '.menu{position:fixed;left:' + left + 'px;top:' + top + 'px;width:' + menuWidth + 'px;pointer-events:auto;background:' + bg + ';color:' + fg + ';border:1px solid ' + border + ';border-radius:10px;padding:5px;box-shadow:0 14px 34px rgba(0,0,0,0.22);backdrop-filter:blur(12px);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;}' +
        '.item{width:100%;text-align:left;border:none;background:transparent;color:' + fg + ';font-size:13px;padding:7px 10px;border-radius:6px;cursor:pointer;display:block;user-select:none;}' +
        '.item:hover{background:' + hover + ';}' +
        '.sep{height:1px;background:' + sep + ';margin:4px 6px;}' +
        '</style>' +
        '<div class="menu" id="ctx-menu"></div>';

      const menuEl = shadow.getElementById('ctx-menu');
      if (!menuEl) return;

      items.forEach(function (entry) {
        if (entry.separator) {
          const divider = document.createElement('div');
          divider.className = 'sep';
          menuEl.appendChild(divider);
          return;
        }
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'item';
        btn.textContent = entry.label;
        // Prevent focus theft so active inputs and text selections stay intact.
        btn.addEventListener('mousedown', function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
        });
        btn.addEventListener('click', function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          closeMenu();
          try {
            entry.run();
          } catch (_) {}
        });
        menuEl.appendChild(btn);
      });
    });
  }

  function installDesktopHotkeys() {
    document.addEventListener(
      'keydown',
      function (event) {
        const key = event.key;
        const lower = key.toLowerCase();
        const mod = event.ctrlKey || event.metaKey;

        // Block browser devtools / source / print shortcuts in release builds.
        if (!DEV_MODE) {
          if (
            key === 'F12' ||
            (mod && event.shiftKey && (lower === 'i' || lower === 'j' || lower === 'c')) ||
            (mod && (lower === 'u' || lower === 'p'))
          ) {
            event.preventDefault();
            return;
          }
        }

        if (key === 'F5' || (mod && lower === 'r')) {
          event.preventDefault();
          window.location.reload();
          return;
        }

        if (event.altKey && key === 'ArrowLeft') {
          event.preventDefault();
          window.history.back();
          return;
        }

        if (event.altKey && key === 'ArrowRight') {
          event.preventDefault();
          window.history.forward();
        }
      },
      true
    );
  }

  // Install input/context listeners immediately so early interactions never miss registration.
  installDesktopContextMenu();
  installDesktopHotkeys();

  function bootstrapDomHooks() {
    const root = document.documentElement;
    if (root && !isExternalOAuthPage()) {
      syncThemeNow(detectDocumentTheme());
      const observer = new MutationObserver(function () {
        syncThemeNow(detectDocumentTheme());
      });
      observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    }

    mountExternalReturnBar();

    window.addEventListener('offline', function () {
      updateOfflineBanner(true);
    });
    window.addEventListener('online', function () {
      updateOfflineBanner(false);
    });
    if (navigator.onLine === false) {
      updateOfflineBanner(true);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrapDomHooks, {
      once: true,
    });
  } else {
    bootstrapDomHooks();
  }
})();
"#;

pub fn build_init_bridge_script(home_origin: &str, dev_mode: bool) -> String {
    let encoded_origin = serde_json::to_string(home_origin)
        .unwrap_or_else(|_| "\"https://mw.vistalineglobal.com\"".to_string());
    let dev_literal = if dev_mode { "true" } else { "false" };
    INIT_BRIDGE_TEMPLATE
        .replace("__HOME_ORIGIN__", &encoded_origin)
        .replace("__DEV_MODE__", dev_literal)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopRuntimeInfo {
    pub platform: &'static str,
    pub os: &'static str,
    pub version: String,
    pub channel: &'static str,
    pub target_url: String,
    pub candidate_urls: Vec<String>,
    pub dev_mode: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EndpointProbeResult {
    pub reachable: bool,
    pub selected_url: Option<String>,
    pub status_code: Option<u16>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveBase64Payload {
    pub filename: String,
    #[serde(default)]
    pub mime_type: String,
    pub base64: String,
}

fn ensure_trusted_caller(window: &WebviewWindow, config: &DesktopConfig) -> Result<(), String> {
    let caller = window
        .url()
        .map_err(|err| format!("无法获取调用来源：{err}"))?;
    let active = config.active_target_url();
    if !is_trusted_bridge_caller(&caller, &active) && !config.is_candidate_origin(&caller) {
        return Err(format!("拒绝来自未授权来源的桥接调用：{caller}"));
    }
    Ok(())
}

async fn probe_single_url(url: &url::Url) -> Result<u16, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .redirect(reqwest::redirect::Policy::limited(5))
        .build()
        .map_err(|err| format!("初始化网络探针失败：{err}"))?;

    let response = match client.head(url.clone()).send().await {
        Ok(res) if res.status().as_u16() == 405 || res.status().as_u16() == 501 => {
            client.get(url.clone()).send().await
        }
        other => other,
    };

    match response {
        Ok(res) => {
            let status = res.status().as_u16();
            if status < 500 {
                Ok(status)
            } else {
                Err(format!("服务端暂时不可用（HTTP {status}）"))
            }
        }
        Err(err) => Err(format!("网络请求失败：{err}")),
    }
}

#[tauri::command]
pub fn get_desktop_runtime(
    app: AppHandle,
    window: WebviewWindow,
    config: State<'_, DesktopConfig>,
) -> Result<DesktopRuntimeInfo, String> {
    ensure_trusted_caller(&window, &config)?;
    Ok(DesktopRuntimeInfo {
        platform: "desktop",
        os: current_os_name(),
        version: app.package_info().version.to_string(),
        channel: "desktop-tauri",
        target_url: config.active_target_url().as_str().to_string(),
        candidate_urls: config
            .candidate_urls()
            .iter()
            .map(|u| u.as_str().to_string())
            .collect(),
        dev_mode: config.dev_mode,
    })
}

#[tauri::command]
pub async fn probe_endpoint(
    window: WebviewWindow,
    config: State<'_, DesktopConfig>,
    url: String,
) -> Result<EndpointProbeResult, String> {
    ensure_trusted_caller(&window, &config)?;
    let parsed = parse_http_url(&url).ok_or_else(|| "目标服务地址格式无效".to_string())?;
    if !config.is_candidate_origin(&parsed) {
        return Err("仅允许探测当前配置的魔丸服务地址".to_string());
    }

    match probe_single_url(&parsed).await {
        Ok(status) => {
            let _ = config.set_active_target_url(parsed.clone());
            Ok(EndpointProbeResult {
                reachable: true,
                selected_url: Some(parsed.as_str().to_string()),
                status_code: Some(status),
                error: None,
            })
        }
        Err(err) => Ok(EndpointProbeResult {
            reachable: false,
            selected_url: None,
            status_code: None,
            error: Some(err),
        }),
    }
}

#[tauri::command]
pub async fn probe_and_select_endpoint(
    window: WebviewWindow,
    config: State<'_, DesktopConfig>,
) -> Result<EndpointProbeResult, String> {
    ensure_trusted_caller(&window, &config)?;
    let candidates: Vec<url::Url> = config.candidate_urls().to_vec();
    let mut last_error = "无可用候选服务地址".to_string();

    for candidate in candidates {
        match probe_single_url(&candidate).await {
            Ok(status) => {
                let _ = config.set_active_target_url(candidate.clone());
                return Ok(EndpointProbeResult {
                    reachable: true,
                    selected_url: Some(candidate.as_str().to_string()),
                    status_code: Some(status),
                    error: None,
                });
            }
            Err(err) => {
                last_error = format!("{}：{}", candidate.as_str(), err);
            }
        }
    }

    Ok(EndpointProbeResult {
        reachable: false,
        selected_url: None,
        status_code: None,
        error: Some(last_error),
    })
}

#[tauri::command]
pub fn open_external_url(
    app: AppHandle,
    window: WebviewWindow,
    config: State<'_, DesktopConfig>,
    url: String,
) -> Result<(), String> {
    ensure_trusted_caller(&window, &config)?;
    open_url_in_system(&app, &url)
}

#[tauri::command]
pub fn sync_window_theme(
    window: WebviewWindow,
    config: State<'_, DesktopConfig>,
    theme: String,
) -> Result<(), String> {
    ensure_trusted_caller(&window, &config)?;
    apply_window_theme(&window, &theme)
}

#[tauri::command]
pub fn read_clipboard_text(
    window: WebviewWindow,
    config: State<'_, DesktopConfig>,
) -> Result<String, String> {
    ensure_trusted_caller(&window, &config)?;
    let mut clipboard =
        arboard::Clipboard::new().map_err(|err| format!("无法访问系统剪贴板：{err}"))?;
    clipboard
        .get_text()
        .map_err(|err| format!("读取剪贴板失败：{err}"))
}

#[tauri::command]
pub fn write_clipboard_text(
    window: WebviewWindow,
    config: State<'_, DesktopConfig>,
    text: String,
) -> Result<(), String> {
    ensure_trusted_caller(&window, &config)?;
    let mut clipboard =
        arboard::Clipboard::new().map_err(|err| format!("无法访问系统剪贴板：{err}"))?;
    clipboard
        .set_text(text)
        .map_err(|err| format!("写入剪贴板失败：{err}"))
}

#[tauri::command]
pub async fn save_base64_file(
    app: AppHandle,
    window: WebviewWindow,
    config: State<'_, DesktopConfig>,
    payload: SaveBase64Payload,
) -> Result<bool, String> {
    ensure_trusted_caller(&window, &config)?;
    let _ = &payload.mime_type;
    tauri::async_runtime::spawn_blocking(move || {
        save_base64_file_dialog(app, payload.filename, payload.base64)
    })
    .await
    .map_err(|err| format!("保存任务异常中断：{err}"))?
}

#[tauri::command]
pub async fn reveal_downloaded_file(
    app: AppHandle,
    window: WebviewWindow,
    config: State<'_, DesktopConfig>,
    path: String,
) -> Result<(), String> {
    ensure_trusted_caller(&window, &config)?;
    tauri::async_runtime::spawn_blocking(move || reveal_recent_download(&app, &path))
        .await
        .map_err(|err| format!("定位文件任务异常中断：{err}"))?
}

#[tauri::command]
pub async fn open_downloaded_file(
    app: AppHandle,
    window: WebviewWindow,
    config: State<'_, DesktopConfig>,
    path: String,
) -> Result<(), String> {
    ensure_trusted_caller(&window, &config)?;
    tauri::async_runtime::spawn_blocking(move || open_recent_download(&app, &path))
        .await
        .map_err(|err| format!("打开文件任务异常中断：{err}"))?
}

#[tauri::command]
pub async fn check_desktop_update(
    app: AppHandle,
    window: WebviewWindow,
    config: State<'_, DesktopConfig>,
    interactive: Option<bool>,
) -> Result<UpdateCheckResult, String> {
    ensure_trusted_caller(&window, &config)?;
    Ok(check_for_updates(app, interactive.unwrap_or(false)).await)
}

#[tauri::command]
pub fn navigate_internal_path(
    app: AppHandle,
    window: WebviewWindow,
    config: State<'_, DesktopConfig>,
    path: String,
) -> Result<(), String> {
    ensure_trusted_caller(&window, &config)?;
    navigate_main_to_path(&app, &path)
}

#[tauri::command]
pub fn open_offline_page(
    app: AppHandle,
    window: WebviewWindow,
    config: State<'_, DesktopConfig>,
    reason: Option<String>,
) -> Result<(), String> {
    ensure_trusted_caller(&window, &config)?;
    open_launcher_or_offline(&app, reason.as_deref())
}

#[cfg(test)]
mod tests {
    use serde_json::Value;

    const APP_COMMANDS: &[&str] = &[
        "get_desktop_runtime",
        "probe_endpoint",
        "probe_and_select_endpoint",
        "open_external_url",
        "sync_window_theme",
        "read_clipboard_text",
        "write_clipboard_text",
        "save_base64_file",
        "reveal_downloaded_file",
        "open_downloaded_file",
        "check_desktop_update",
        "navigate_internal_path",
        "open_offline_page",
    ];

    fn assert_capability_allows_all_commands(raw_json: &str, name: &str) {
        let parsed: Value = serde_json::from_str(raw_json).unwrap();
        let perms: Vec<&str> = parsed
            .get("permissions")
            .and_then(Value::as_array)
            .expect("permissions must be an array")
            .iter()
            .filter_map(Value::as_str)
            .collect();

        for cmd in APP_COMMANDS {
            let expected = format!("allow-{}", cmd.replace('_', "-"));
            assert!(
                perms.contains(&expected.as_str()),
                "capability {name} is missing permission {expected} for remote command {cmd}"
            );
        }
    }

    #[test]
    fn remote_capabilities_allow_all_app_bridge_commands() {
        let build_rs = include_str!("../build.rs");
        for cmd in APP_COMMANDS {
            assert!(
                build_rs.contains(&format!("\"{cmd}\"")),
                "build.rs AppManifest is missing command {cmd}"
            );
        }

        assert_capability_allows_all_commands(
            include_str!("../capabilities/default.json"),
            "default.json",
        );
        assert_capability_allows_all_commands(
            include_str!("../capabilities/dev.json"),
            "dev.json",
        );
    }
}
