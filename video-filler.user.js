// ==UserScript==
// @name         视频填充器
// @name:zh-CN   视频填充器
// @namespace    urn:video-filler-pro
// @version      3.2.4
// @description  Universal mobile fullscreen video aspect-ratio filler with Top-Layer never-vanish UI, auto-landscape & CSS 90° rotation, closed Shadow DOM & nested iframe support, bare <video> fullscreen upgrade, pinch-zoom & diagnostics.
// @description:zh-CN 全网通用视频全屏比例填充器：顶层不消失悬浮球、全屏自动横屏与强制90°旋转、拦截原生video全屏、穿透Closed Shadow DOM与多层iframe、长按拖动极简UI与本地诊断。
// @author       Wuzhenshi / 视频填充器 contributors
// @license      MIT
// @match        *://*/*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        unsafeWindow
// ==/UserScript==

/*
 * MIT License
 * Copyright (c) 2026 视频填充器 contributors
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

(function startVideoFiller() {
  'use strict';

  const APP_NAME = '视频填充器';
  const VERSION = '3.2.4';
  const STORAGE_KEY = 'video-filler-pro.prefs.v3';
  const LEGACY_KEYS = [
    'youtube-mobile-fullscreen-pro.prefs.v3',
    'youtube-mobile-fullscreen-pro.prefs.v2',
    'youtube-mobile-fullscreen-pro.preferences.v2'
  ];
  const ATTR_PREFIX = 'data-vf-';
  const MSG_TAG = '__vf_bridge_v32__';
  const HOOK_FLAG = '__vf_hooked_v32__';

  const PAGE_WIN = (() => {
    try { return typeof unsafeWindow !== 'undefined' && unsafeWindow ? unsafeWindow : window; }
    catch { return window; }
  })();

  const IS_TOP_FRAME = (() => {
    try { return window.self === window.top; } catch { return false; }
  })();

  const CURRENT_HOST = (location.hostname || 'local').toLowerCase();

  // 主流视频网站与通用 H5 播放器容器选择器
  const KNOWN_SHELLS = [
    '#player-container-id', 'ytm-player', '#player-full-bleed-container', '#movie_player', '.html5-video-player',
    '.bpx-player-container', '.mplayer', '#bilibili-player', '.bilibili-player-area', '.player-wrap',
    '.dplayer', '.art-video-player', '.video-js', '.plyr', '.jwplayer', '.xgplayer', '.prism-player',
    '.shaka-video-container', '.fp-player', '.mejs__container', '.clappr-player', '.fluid_video_wrapper',
    '.ckplayer', '.mui-player', '.tcp-player', '.ali-player', '.chimee-container',
    '[data-testid="videoPlayer"]', '[data-testid="videoComponent"]',
    '.video-player__container', '.video-player', '.watch-video--player-view',
    '.iqp-player', '.txp_player', '.youku-film-player', '.mango-player', '.web-player'
  ].join(', ');

  const KNOWN_INNER_WRAPS = [
    '#player.player-api', '#movie_player', '.html5-video-player', '.html5-video-container',
    '.bpx-player-video-wrap', '.bpx-player-video-perch', '.mplayer-video-wrap', 'bwp-video',
    '.dplayer-video-wrap', '.art-video-player', '.plyr__video-wrapper', '.jw-media',
    'xg-video-container', '.xgplayer-video', '.vjs-video-container', '.video-ref',
    '.txp_video_container', '.iqp-video', '.web-player-video-wrap', '.prism-video'
  ].join(', ');

  const CONTROLS_GUARD = [
    '.ytp-chrome-bottom', '.ytp-chrome-top', '.ytp-progress-bar-container',
    '.player-controls-bottom', '.player-controls-top',
    '.ytp-settings-menu', '.ytp-popup',
    '.bpx-player-control-bottom', '.bpx-player-control-top', '.bpx-player-sending-area',
    '.dplayer-controller', '.art-bottom', '.art-controls', '.vjs-control-bar',
    '.plyr__controls', '.jw-controls', '.xgplayer-controls', '.shaka-controls-container',
    '.prism-controlbar', '.tcp-control-bar',
    'button', 'input', 'a', '[role="slider"]', '[role="button"]'
  ].join(', ');

  const SIDES = ['top', 'right', 'bottom', 'left'];
  const ZERO_BOX = Object.freeze({ top: 0, right: 0, bottom: 0, left: 0 });

  const DEFAULT_POS = Object.freeze({
    land: Object.freeze({ rx: 1, ry: 0.04 }),
    port: Object.freeze({ rx: 1, ry: 0.04 })
  });

  const DEFAULTS = Object.freeze({
    repair: true,
    mode: 'auto',             // auto | cover | contain | stretch
    zoom: 100,                // 100..250（当前视频临时生效）
    x: 0,                     // -100..100
    y: 0,                     // -100..100
    autoLandscape: true,      // 横屏片源进全屏自动横屏（硬件锁优先，失败可手动/自动旋转）
    upgradeVideoFs: true,     // 拦截 bare <video>.requestFullscreen() 升级为容器全屏，防止 UI 消失
    cutoutCover: true,        // 注入 viewport-fit=cover 请求挖孔区延展
    safeBalance: false,       // 对称留出安全区（避开挖孔并居中）
    bars: false,              // 自动检测并裁切内嵌黑边
    directPinch: true,        // 屏幕直接双指捏合缩放
    fullscreenOnlyUI: false,  // 仅在全屏时显示悬浮球
    disabledHosts: [],        // 按域名停用列表
    pos: DEFAULT_POS
  });

  const MODE_LABELS = {
    auto: '智能（横屏填充/竖屏完整）',
    cover: '等比例填充',
    contain: '原始比例',
    stretch: '强制拉伸'
  };

  const MODE_SHORT = {
    auto: '智能',
    cover: '填充',
    contain: '原始',
    stretch: '拉伸'
  };

  const NATIVE_FIT_MAP = {
    cover: 'cover',
    contain: 'contain',
    stretch: 'fill'
  };

  const FULL_MODE_LABELS = {
    inline: '普通页面',
    native: '原生 DOM 全屏',
    iframeFull: '嵌入式 iframe 全屏',
    player: '脚本 Fullscreen API 全屏',
    cssTop: 'CSS 顶层(Popover)全屏',
    css: 'CSS 视口全屏',
    page: '网页模拟全屏',
    video: '浏览器独立视频层全屏',
    pip: '画中画'
  };

  // ==================== 防止重复挂载 ====================
  const html = document.documentElement;
  if (!html) {
    const waitForRoot = new MutationObserver(() => {
      if (!document.documentElement) return;
      waitForRoot.disconnect();
      startVideoFiller();
    });
    waitForRoot.observe(document, { childList: true });
    return;
  }
  if (html.hasAttribute(ATTR_PREFIX + 'running')) return;
  html.setAttribute(ATTR_PREFIX + 'running', VERSION);

  // ==================== 基础工具 ====================
  const errors = [];
  function recordError(context, err) {
    const name = String(err?.name || 'Error').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48);
    const msg = String(err?.message || '').replace(/https?:\/\/\S+/g, '[url]').slice(0, 80);
    const entry = msg ? `${context} [${name}: ${msg}]` : `${context} [${name}]`;
    const last = errors[errors.length - 1];
    if (last && last.entry === entry) last.count++;
    else errors.push({ entry, count: 1 });
    if (errors.length > 18) errors.shift();
  }

  function guard(context, fn) {
    return (...args) => {
      try {
        return fn(...args);
      } catch (err) {
        recordError(context, err);
      }
    };
  }

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  function px(v) {
    return `${Math.round(v * 100) / 100}px`;
  }

  function box(x, y, w, h) {
    return { x, y, w: Math.max(0, w), h: Math.max(0, h) };
  }

  function bounds(node) {
    if (!node || !node.getBoundingClientRect) return null;
    const r = node.getBoundingClientRect();
    return box(r.left, r.top, r.width, r.height);
  }

  function intersect(a, b) {
    if (!a || !b) return box(0, 0, 0, 0);
    const x = Math.max(a.x, b.x);
    const y = Math.max(a.y, b.y);
    return box(x, y, Math.min(a.x + a.w, b.x + b.w) - x, Math.min(a.y + a.h, b.y + b.h) - y);
  }

  function setStyle(node, prop, val) {
    if (node && node.style.getPropertyValue(prop) !== val) {
      node.style.setProperty(prop, val);
    }
  }

  function setImpStyle(node, prop, val) {
    if (!node) return;
    if (node.style.getPropertyValue(prop) !== val || node.style.getPropertyPriority(prop) !== 'important') {
      node.style.setProperty(prop, val, 'important');
    }
  }

  function buzz(ms = 16) {
    try { navigator.vibrate?.(ms); } catch {}
  }

  function getMediaSize(media) {
    if (!media) return { w: 0, h: 0 };
    if (media.tagName === 'VIDEO') {
      return { w: media.videoWidth || 0, h: media.videoHeight || 0 };
    }
    if (media.tagName === 'CANVAS') {
      return { w: media.width || 0, h: media.height || 0 };
    }
    return { w: 0, h: 0 };
  }

  function isMediaPaused(media) {
    if (!media) return true;
    if (media.tagName === 'VIDEO') return Boolean(media.paused);
    return false;
  }

  // ==================== 跨站全局存储 ====================
  function readStore(key) {
    try {
      if (typeof GM_getValue === 'function') {
        const val = GM_getValue(key, null);
        if (val !== null && val !== undefined) return typeof val === 'string' ? JSON.parse(val) : val;
      }
    } catch {}
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) return JSON.parse(raw);
    } catch {}
    return null;
  }

  function writeStore(key, obj) {
    let saved = false;
    try {
      if (typeof GM_setValue === 'function') {
        GM_setValue(key, obj);
        saved = true;
      }
    } catch (err) {
      recordError('写入全局存储', err);
    }
    try {
      localStorage.setItem(key, JSON.stringify(obj));
      saved = true;
    } catch {}
    return saved;
  }

  function sanitizePos(raw) {
    const cleanPair = (pair, fallback) => ({
      rx: typeof pair?.rx === 'number' && Number.isFinite(pair.rx) ? clamp(pair.rx, 0, 1) : fallback.rx,
      ry: typeof pair?.ry === 'number' && Number.isFinite(pair.ry) ? clamp(pair.ry, 0, 1) : fallback.ry
    });
    return {
      land: cleanPair(raw?.land, DEFAULT_POS.land),
      port: cleanPair(raw?.port, DEFAULT_POS.port)
    };
  }

  function sanitizePrefs(raw, keepSessionZoom = false) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const num = (k, lo, hi) =>
      typeof src[k] === 'number' && Number.isFinite(src[k]) ? clamp(Math.round(src[k]), lo, hi) : DEFAULTS[k];
    const hosts = Array.isArray(src.disabledHosts)
      ? [...new Set(src.disabledHosts.filter(h => typeof h === 'string' && h.length > 0 && h.length < 120))].slice(0, 200)
      : [];
    return {
      repair: src.repair !== false,
      mode: Object.prototype.hasOwnProperty.call(MODE_LABELS, src.mode) ? src.mode : DEFAULTS.mode,
      zoom: keepSessionZoom ? num('zoom', 100, 250) : 100,
      x: keepSessionZoom ? num('x', -100, 100) : 0,
      y: keepSessionZoom ? num('y', -100, 100) : 0,
      autoLandscape: src.autoLandscape !== false,
      upgradeVideoFs: src.upgradeVideoFs !== false,
      cutoutCover: src.cutoutCover !== false,
      safeBalance: src.safeBalance === true || src.safe === true,
      bars: src.bars === true,
      directPinch: src.directPinch !== false,
      fullscreenOnlyUI: src.fullscreenOnlyUI === true,
      disabledHosts: hosts,
      pos: sanitizePos(src.pos)
    };
  }

  let prefs = sanitizePrefs(DEFAULTS, false);
  function loadPrefs() {
    const current = readStore(STORAGE_KEY);
    if (current !== null) {
      prefs = sanitizePrefs(current, false);
      return;
    }
    for (const k of LEGACY_KEYS) {
      const old = readStore(k);
      if (old !== null) {
        prefs = sanitizePrefs(old, false);
        return;
      }
    }
  }
  loadPrefs();

  function isHostDisabled() {
    return prefs.disabledHosts.includes(CURRENT_HOST);
  }

  // ==================== 模块一：早期原型劫持（穿透 Closed Shadow DOM & 拦截原生全屏/自动横屏） ====================
  const trackedShadowRoots = new Set(); // WeakRef<ShadowRoot>
  const observedShadowRoots = new WeakSet();
  const shadowMediaObserver = new MutationObserver(guard('Shadow DOM 新增视频', (records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1 || !node.isConnected) continue;
        if (!node.matches?.('video, bwp-video, bwp-video canvas') && !node.querySelector?.('video, bwp-video')) continue;
        ensureEngineActivated();
        engineScheduleUpdate?.(true);
        return;
      }
    }
  }));
  const hookStats = {
    shadowHooked: false,
    fsHooked: false,
    videoFsUpgraded: 0,
    orientationLocked: false,
    orientationLockReason: '未触发'
  };

  function rememberShadowRoot(sr) {
    if (!sr || observedShadowRoots.has(sr)) return;
    try {
      shadowMediaObserver.observe(sr, { childList: true, subtree: true });
      observedShadowRoots.add(sr);
      if (typeof WeakRef !== 'function') return;
      trackedShadowRoots.add(new WeakRef(sr));
      if (trackedShadowRoots.size > 400) {
        for (const ref of trackedShadowRoots) {
          if (!ref.deref()) trackedShadowRoots.delete(ref);
        }
      }
    } catch {}
  }

  function lockLandscapeHardware(reason = 'auto') {
    if (!IS_TOP_FRAME) {
      try { window.top?.postMessage({ [MSG_TAG]: 'req-landscape', lock: true, reason }, '*'); } catch {}
    }
    try {
      const ori = PAGE_WIN.screen?.orientation || screen.orientation;
      if (ori && typeof ori.lock === 'function') {
        const p = ori.lock('landscape');
        if (p && typeof p.then === 'function') {
          return p.then(() => {
            hookStats.orientationLocked = true;
            hookStats.orientationLockReason = `已锁定横屏 (${reason})`;
            return true;
          }).catch(err => {
            hookStats.orientationLockReason = `硬件锁被拒绝: ${err?.name || 'Error'}`;
            return false;
          });
        }
      }
    } catch (err) {
      hookStats.orientationLockReason = `硬件锁异常: ${err?.name || 'Error'}`;
    }
    return Promise.resolve(false);
  }

  function unlockOrientationHardware() {
    if (!IS_TOP_FRAME) {
      try { window.top?.postMessage({ [MSG_TAG]: 'req-landscape', lock: false }, '*'); } catch {}
    }
    if (!hookStats.orientationLocked) return;
    hookStats.orientationLocked = false;
    try {
      const ori = PAGE_WIN.screen?.orientation || screen.orientation;
      ori?.unlock?.();
      hookStats.orientationLockReason = '已随退出全屏解锁方向';
    } catch {}
  }

  function shouldAutoLandscapeForMedia(media) {
    if (!prefs.autoLandscape) return false;
    if (!media) return true;
    const { w, h } = getMediaSize(media);
    // 明确是竖屏短视频（高 > 宽 * 1.05）不强制横屏，横屏/方屏/未加载完默认横屏
    if (w > 0 && h > 0 && h > w * 1.05) return false;
    return true;
  }

  function findSafeFullscreenUpgradeTarget(video) {
    if (!video || video.tagName !== 'VIDEO') return null;
    const known = closestCrossShadow(video, KNOWN_SHELLS);
    if (known && known !== document.body && known !== html && known !== video) {
      return known;
    }
    const vr = bounds(video);
    const parent = video.parentElement;
    if (!parent || parent === document.body || parent === html) return null;
    const pr = bounds(parent);
    // 父容器尺寸接近视频（播放器包裹层），升级后保留控件且不丢失悬浮 UI
    if (vr && pr && pr.w <= Math.max(vr.w * 1.5, vr.w + 90) && pr.h <= Math.max(vr.h * 1.5, vr.h + 110)) {
      return parent;
    }
    return null;
  }

  function installEarlyPageHooks() {
    if (isHostDisabled()) return;

    // 1. 劫持 attachShadow 捕获所有 closed Shadow DOM
    try {
      const ElProto = PAGE_WIN.Element?.prototype;
      if (ElProto && typeof ElProto.attachShadow === 'function' && !ElProto.attachShadow[HOOK_FLAG]) {
        const origAttach = ElProto.attachShadow;
        const wrappedAttach = function (...args) {
          const sr = origAttach.apply(this, args);
          if (sr && this?.getAttribute?.(ATTR_PREFIX + 'ui') === null) {
            rememberShadowRoot(sr);
            setTimeout(() => {
              if (sr.querySelector?.('video, bwp-video')) ensureEngineActivated();
              engineScheduleUpdate?.(true);
            }, 60);
          }
          return sr;
        };
        wrappedAttach[HOOK_FLAG] = true;
        ElProto.attachShadow = wrappedAttach;
        hookStats.shadowHooked = true;
      }
    } catch (err) {
      recordError('attachShadow 钩子', err);
    }

    // 2. 劫持 requestFullscreen / webkitRequestFullscreen：保留用户手势触发自动横屏 + 升级 bare <video> 全屏
    try {
      const ElProto = PAGE_WIN.Element?.prototype;
      const VideoProto = PAGE_WIN.HTMLVideoElement?.prototype;

      const wrapFsMethod = (proto, methodName) => {
        if (!proto || typeof proto[methodName] !== 'function' || proto[methodName][HOOK_FLAG]) return;
        const origFn = proto[methodName];
        const wrapped = function (...args) {
          if (isHostDisabled()) return origFn.apply(this, args);

          const isBareVideo = this?.tagName === 'VIDEO';
          let target = this;
          let upgraded = false;

          if (isBareVideo && prefs.upgradeVideoFs) {
            const shell = findSafeFullscreenUpgradeTarget(this);
            if (shell && typeof shell[methodName] === 'function') {
              target = shell;
              upgraded = true;
            }
          }

          const media = isBareVideo ? this : target?.querySelector?.('video') || null;
          const wantLand = shouldAutoLandscapeForMedia(media);

          const callOriginalFallback = () => origFn.apply(this, args);

          try {
            const ret = origFn.apply(target, args);
            if (upgraded) hookStats.videoFsUpgraded++;
            if (ret && typeof ret.then === 'function') {
              return ret.then(
                val => {
                  if (wantLand) lockLandscapeHardware('requestFullscreen');
                  ensureEngineActivated();
                  engineScheduleUpdate?.(true);
                  return val;
                },
                err => {
                  if (upgraded) return callOriginalFallback();
                  throw err;
                }
              );
            }
            if (wantLand) setTimeout(() => lockLandscapeHardware('legacy-fs'), 50);
            return ret;
          } catch (err) {
            if (upgraded) return callOriginalFallback();
            throw err;
          }
        };
        wrapped[HOOK_FLAG] = true;
        proto[methodName] = wrapped;
        hookStats.fsHooked = true;
      };

      wrapFsMethod(ElProto, 'requestFullscreen');
      wrapFsMethod(ElProto, 'webkitRequestFullscreen');

      // 拦截 iOS/旧内核风格的 webkitEnterFullscreen，尽量升级为标准容器全屏
      if (VideoProto && typeof VideoProto.webkitEnterFullscreen === 'function' && !VideoProto.webkitEnterFullscreen[HOOK_FLAG]) {
        const origEnter = VideoProto.webkitEnterFullscreen;
        const wrappedEnter = function (...args) {
          if (!isHostDisabled() && prefs.upgradeVideoFs) {
            const shell = findSafeFullscreenUpgradeTarget(this);
            if (shell && typeof shell.requestFullscreen === 'function') {
              try {
                const p = shell.requestFullscreen({ navigationUI: 'hide' });
                hookStats.videoFsUpgraded++;
                if (p && typeof p.then === 'function') {
                  p.then(() => {
                    if (shouldAutoLandscapeForMedia(this)) lockLandscapeHardware('enterFs-upgrade');
                  }).catch(() => {
                    try { origEnter.apply(this, args); } catch {}
                  });
                }
                return;
              } catch {}
            }
          }
          return origEnter.apply(this, args);
        };
        wrappedEnter[HOOK_FLAG] = true;
        VideoProto.webkitEnterFullscreen = wrappedEnter;
      }
    } catch (err) {
      recordError('Fullscreen 钩子', err);
    }
  }

  installEarlyPageHooks();

  // ==================== 模块二：viewport-fit=cover 挖孔延展 ====================
  const viewportMetaState = {
    original: null,
    current: null,
    applied: false,
    observer: null
  };

  function syncViewportMeta(forceEnabled = null) {
    const enabled = forceEnabled !== null ? Boolean(forceEnabled) : prefs.cutoutCover;
    if (!IS_TOP_FRAME) {
      try {
        window.top?.postMessage({ [MSG_TAG]: 'ensure-cutout', enabled }, '*');
      } catch {}
      viewportMetaState.applied = enabled;
      viewportMetaState.current = enabled ? '已通知顶层窗口启用 viewport-fit=cover' : '已关闭';
      return;
    }

    const head = document.head || document.documentElement;
    if (!head) return;
    let meta = document.querySelector('meta[name="viewport"]');
    if (!meta) {
      if (!enabled) return;
      meta = document.createElement('meta');
      meta.setAttribute('name', 'viewport');
      meta.setAttribute('content', 'width=device-width, initial-scale=1.0, viewport-fit=cover');
      head.appendChild(meta);
      viewportMetaState.original = '(页面原本缺失 meta viewport)';
      viewportMetaState.current = meta.getAttribute('content');
      viewportMetaState.applied = true;
      return;
    }

    const raw = meta.getAttribute('content') || '';
    if (viewportMetaState.original === null) viewportMetaState.original = raw;

    const parts = raw.split(',').map(s => s.trim()).filter(Boolean);
    const filtered = parts.filter(p => !/^viewport-fit\s*=/i.test(p));

    if (enabled) {
      filtered.push('viewport-fit=cover');
      const next = filtered.join(', ');
      if (raw !== next) meta.setAttribute('content', next);
      viewportMetaState.current = next;
      viewportMetaState.applied = true;
    } else {
      const restored = viewportMetaState.original || filtered.join(', ');
      if (raw !== restored) meta.setAttribute('content', restored);
      viewportMetaState.current = restored;
      viewportMetaState.applied = false;
    }
  }

  function startViewportMetaGuard() {
    if (!IS_TOP_FRAME || viewportMetaState.observer) return;
    syncViewportMeta();
    const target = document.head || document.documentElement;
    if (!target) return;
    viewportMetaState.observer = new MutationObserver(guard('守护 viewport-fit', () => {
      if (!prefs.cutoutCover) return;
      const meta = document.querySelector('meta[name="viewport"]');
      if (!meta || !/viewport-fit\s*=\s*cover/i.test(meta.getAttribute('content') || '')) {
        syncViewportMeta();
      }
    }));
    viewportMetaState.observer.observe(target, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['content']
    });
  }

  // ==================== 模块三：多层嵌套 iframe 协作桥 ====================
  let hostReportedFullscreen = false;
  let lastNotifiedIframe = null;
  let topIframeHoldingFs = false;

  function broadcastToChildIframes(payload) {
    const frames = document.querySelectorAll('iframe');
    for (const f of frames) {
      try { f.contentWindow?.postMessage(payload, '*'); } catch {}
    }
  }

  window.addEventListener('message', guard('跨框消息处理', e => {
    const data = e.data;
    if (!data || typeof data !== 'object' || !data[MSG_TAG]) return;

    if (data[MSG_TAG] === 'ensure-cutout') {
      if (IS_TOP_FRAME && !isHostDisabled()) {
        syncViewportMeta(Boolean(data.enabled));
        if (data.enabled) startViewportMetaGuard();
      } else if (!IS_TOP_FRAME) {
        try { window.parent?.postMessage(data, '*'); } catch {}
      }
    } else if (data[MSG_TAG] === 'req-landscape') {
      if (IS_TOP_FRAME && !isHostDisabled()) {
        if (data.lock) lockLandscapeHardware(data.reason || 'iframe-req');
        else unlockOrientationHardware();
      } else if (!IS_TOP_FRAME) {
        try { window.parent?.postMessage(data, '*'); } catch {}
      }
    } else if (data[MSG_TAG] === 'host-fs' && !IS_TOP_FRAME) {
      hostReportedFullscreen = Boolean(data.active);
      // 递归转发给更深层的嵌套 iframe
      broadcastToChildIframes(data);
      if (hostReportedFullscreen) ensureEngineActivated();
      engineScheduleUpdate?.(true);
    }
  }));

  if (IS_TOP_FRAME) {
    const onTopFsChange = guard('顶层全屏检测', () => {
      const full = document.fullscreenElement || document.webkitFullscreenElement || null;
      topIframeHoldingFs = Boolean(full && full.tagName === 'IFRAME');

      if (lastNotifiedIframe && lastNotifiedIframe !== full) {
        try { lastNotifiedIframe.contentWindow?.postMessage({ [MSG_TAG]: 'host-fs', active: false }, '*'); } catch {}
        lastNotifiedIframe = null;
      }
      if (full && full.tagName === 'IFRAME') {
        lastNotifiedIframe = full;
        if (!isHostDisabled()) {
          if (prefs.cutoutCover) startViewportMetaGuard();
          if (prefs.autoLandscape) lockLandscapeHardware('top-iframe-fs');
        }
        try { full.contentWindow?.postMessage({ [MSG_TAG]: 'host-fs', active: true }, '*'); } catch {}
      } else if (!full) {
        unlockOrientationHardware();
      }
      engineScheduleUpdate?.(false);
    });
    document.addEventListener('fullscreenchange', onTopFsChange);
    document.addEventListener('webkitfullscreenchange', onTopFsChange);
  }

  // ==================== Shadow DOM 穿透扫描 ====================
  function getDeepFullscreenEl() {
    let el = document.fullscreenElement || document.webkitFullscreenElement || null;
    let depth = 0;
    while (el && el.shadowRoot && el.shadowRoot.fullscreenElement && depth < 6) {
      el = el.shadowRoot.fullscreenElement;
      depth++;
    }
    return el;
  }

  function collectMediaElements(root = document, maxDepth = 4) {
    const found = new Set();
    const visitedScopes = new Set();

    const scanScope = (scope, depth) => {
      if (!scope || visitedScopes.has(scope) || depth > maxDepth) return;
      visitedScopes.add(scope);
      try {
        const vids = scope.querySelectorAll?.('video');
        if (vids) {
          for (const v of vids) found.add(v);
        }
        // B站 WebAssembly 软解 <bwp-video> 内部的 <canvas>
        const bwps = scope.querySelectorAll?.('bwp-video canvas');
        if (bwps) {
          for (const c of bwps) found.add(c);
        }
        if (depth < maxDepth) {
          const all = scope.querySelectorAll?.('*');
          if (all && (all.length < 3000 || found.size === 0)) {
            for (const node of all) {
              if (node.shadowRoot && node.getAttribute?.(ATTR_PREFIX + 'ui') === null) {
                rememberShadowRoot(node.shadowRoot);
                scanScope(node.shadowRoot, depth + 1);
              }
            }
          }
        }
      } catch {}
    };

    scanScope(root, 0);

    // 扫描通过 attachShadow 捕获的 closed ShadowRoot
    for (const ref of trackedShadowRoots) {
      const sr = ref.deref();
      if (!sr) {
        trackedShadowRoots.delete(ref);
        continue;
      }
      if (sr.host?.isConnected) {
        scanScope(sr, 1);
      }
    }

    return [...found];
  }

  function closestCrossShadow(node, selector) {
    let cur = node;
    let steps = 0;
    while (cur && steps < 26) {
      if (cur.nodeType === 1 && cur.matches?.(selector)) return cur;
      if (cur.parentElement) cur = cur.parentElement;
      else if (cur.getRootNode && cur.getRootNode().host) cur = cur.getRootNode().host;
      else break;
      steps++;
    }
    return null;
  }

  function containsCrossShadow(ancestor, target) {
    if (!ancestor || !target) return false;
    if (ancestor === target) return true;
    if (ancestor.contains?.(target)) return true;
    let cur = target;
    let steps = 0;
    while (cur && steps < 26) {
      if (cur === ancestor) return true;
      if (cur.parentElement) cur = cur.parentElement;
      else if (cur.getRootNode && cur.getRootNode().host) cur = cur.getRootNode().host;
      else break;
      steps++;
    }
    return false;
  }

  // ==================== 纯数学几何与黑边检测 ====================
  function resolveFitMode(mode, area) {
    if (mode === 'auto') return area.w >= area.h ? 'cover' : 'contain';
    return mode;
  }

  function calcMargins(container, inner) {
    if (!container || !inner) return null;
    const vis = intersect(container, inner);
    if (vis.w <= 0 || vis.h <= 0) return null;
    return {
      top: Math.max(0, vis.y - container.y),
      left: Math.max(0, vis.x - container.x),
      bottom: Math.max(0, container.y + container.h - (vis.y + vis.h)),
      right: Math.max(0, container.x + container.w - (vis.x + vis.w))
    };
  }

  function balancedSafeStage(rawStage, view, safe) {
    const inner = box(
      view.x + safe.left,
      view.y + safe.top,
      view.w - safe.left - safe.right,
      view.h - safe.top - safe.bottom
    );
    const usable = intersect(rawStage, inner);
    const dx = Math.max(usable.x - rawStage.x, (rawStage.x + rawStage.w) - (usable.x + usable.w), 0);
    const dy = Math.max(usable.y - rawStage.y, (rawStage.y + rawStage.h) - (usable.y + usable.h), 0);
    return box(rawStage.x + dx, rawStage.y + dy, rawStage.w - 2 * dx, rawStage.h - 2 * dy);
  }

  function computeGeometry(stage, vidW, vidH, crop, settings, effectiveMode) {
    const contentW = Math.max(1, vidW * (1 - crop.left - crop.right));
    const contentH = Math.max(1, vidH * (1 - crop.top - crop.bottom));
    const zx = stage.w / contentW;
    const zy = stage.h / contentH;
    const uniform = effectiveMode === 'cover' ? Math.max(zx, zy) : Math.min(zx, zy);
    const mag = settings.zoom / 100;
    const sx = (effectiveMode === 'stretch' ? zx : uniform) * mag;
    const sy = (effectiveMode === 'stretch' ? zy : uniform) * mag;

    const visW = contentW * sx;
    const visH = contentH * sy;
    const rangeX = Math.abs(visW - stage.w) / 2;
    const rangeY = Math.abs(visH - stage.h) / 2;

    const content = box(
      stage.x + (stage.w - visW) / 2 + (settings.x * rangeX) / 100,
      stage.y + (stage.h - visH) / 2 + (settings.y * rangeY) / 100,
      visW,
      visH
    );
    const image = box(
      content.x - vidW * crop.left * sx,
      content.y - vidH * crop.top * sy,
      vidW * sx,
      vidH * sy
    );
    return {
      image,
      content,
      visible: intersect(stage, content),
      rangeX,
      rangeY,
      sx,
      sy
    };
  }

  function detectFrameBars(rgba, w, h) {
    const lum = i => Math.max(rgba[i], rgba[i + 1], rgba[i + 2]);
    let brightPixels = 0;
    for (let y = Math.floor(h * 0.25); y < h * 0.75; y += 2) {
      for (let x = Math.floor(w * 0.25); x < w * 0.75; x += 2) {
        if (lum((y * w + x) * 4) >= 45) brightPixels++;
      }
    }
    if (brightPixels < (w * h) / 100) return null;

    function scanAxis(horizontal) {
      const depth = horizontal ? h : w;
      const span = horizontal ? w : h;
      const s0 = Math.floor(span * 0.2);
      const s1 = Math.ceil(span * 0.8);
      const isDarkLine = idx => {
        let lit = 0;
        for (let i = s0; i < s1; i++) {
          const off = (horizontal ? idx * w + i : i * w + idx) * 4;
          if (lum(off) > 22) lit++;
        }
        return lit / (s1 - s0) < 0.08;
      };
      const walk = rev => {
        const limit = Math.floor(depth * 0.32);
        for (let i = 0; i < limit; i++) {
          const line = rev ? depth - 1 - i : i;
          const next = rev ? line - 1 : line + 1;
          if (!isDarkLine(line) && !isDarkLine(next)) return i;
        }
        return -1;
      };
      const a = walk(false);
      const b = walk(true);
      const tol = Math.max(2, depth * 0.035);
      if (a < 2 || b < 2 || Math.abs(a - b) > tol) return [0, 0];
      return [(a - 1) / depth, (b - 1) / depth];
    }

    const [top, bottom] = scanAxis(true);
    const [left, right] = scanAxis(false);
    return { top, right, bottom, left };
  }

  function sameCrop(a, b) {
    return Boolean(a && b && SIDES.every(s => Math.abs(a[s] - b[s]) <= 0.025 && Boolean(a[s]) === Boolean(b[s])));
  }

  function hasCrop(c) {
    return SIDES.some(s => c[s] > 0.005);
  }

  // ==================== 页面样式 & 极简 Top-Layer UI 样式 ====================
  const PAGE_CSS = `
    /* 彻底清除 Popover UA 默认白底/边框/居中，确保悬浮球宿主透明且不阻挡点击 */
    [data-vf-ui],
    [data-vf-ui][popover],
    [data-vf-ui]:popover-open {
      margin: 0 !important;
      padding: 0 !important;
      border: 0 !important;
      outline: 0 !important;
      background: transparent !important;
      overflow: visible !important;
      width: auto !important;
      height: auto !important;
      min-width: 0 !important;
      min-height: 0 !important;
      max-width: none !important;
      max-height: none !important;
      pointer-events: none !important;
      box-shadow: none !important;
    }
    [data-vf-ui]::backdrop {
      display: none !important;
      background: transparent !important;
      pointer-events: none !important;
    }

    [data-vf-chain="shell"] {
      width: 100% !important;
      height: 100% !important;
      min-width: 0 !important;
      min-height: 0 !important;
      max-width: none !important;
      max-height: none !important;
      margin: 0 !important;
      padding: 0 !important;
      border: 0 !important;
      aspect-ratio: auto !important;
      box-sizing: border-box !important;
      overflow: hidden !important;
    }
    [data-vf-chain="inner"] {
      width: 100% !important;
      height: 100% !important;
      min-width: 0 !important;
      min-height: 0 !important;
      max-width: none !important;
      max-height: none !important;
      margin: 0 !important;
      padding: 0 !important;
      border: 0 !important;
      aspect-ratio: auto !important;
      box-sizing: border-box !important;
      overflow: hidden !important;
    }
    video[data-vf-native-fit]:fullscreen { object-position: center !important; }
    video[data-vf-native-fit="cover"]:fullscreen { object-fit: cover !important; }
    video[data-vf-native-fit="contain"]:fullscreen { object-fit: contain !important; }
    video[data-vf-native-fit="fill"]:fullscreen { object-fit: fill !important; }

    /* CSS 替代全屏 */
    [data-vf-expanded="1"] {
      position: fixed !important;
      inset: var(--vf-exp-top, 0px) auto auto var(--vf-exp-left, 0px) !important;
      width: var(--vf-exp-w, 100vw) !important;
      height: var(--vf-exp-h, 100vh) !important;
      max-width: none !important;
      max-height: none !important;
      min-width: 0 !important;
      min-height: 0 !important;
      margin: 0 !important;
      padding: 0 !important;
      border: 0 !important;
      box-sizing: border-box !important;
      overflow: hidden !important;
      background: #000 !important;
      transform: none !important;
      z-index: 2147483645 !important;
    }
    [data-vf-expanded="1"]::backdrop { background: #000 !important; }

    /* CSS 90° 强制横屏旋转（当手机锁死竖屏或网页模拟全屏无法调用硬件横屏时的强力兜底！） */
    [data-vf-rotated="90"] {
      position: fixed !important;
      top: 50% !important;
      left: 50% !important;
      right: auto !important;
      bottom: auto !important;
      width: var(--vf-rot-w, 100vh) !important;
      height: var(--vf-rot-h, 100vw) !important;
      max-width: none !important;
      max-height: none !important;
      min-width: 0 !important;
      min-height: 0 !important;
      margin: 0 !important;
      padding: 0 !important;
      border: 0 !important;
      box-sizing: border-box !important;
      overflow: hidden !important;
      background: #000 !important;
      transform: translate(-50%, -50%) rotate(90deg) !important;
      transform-origin: center center !important;
      z-index: 2147483645 !important;
    }
    [data-vf-rotated="90"]::backdrop { background: #000 !important; }

    html[data-vf-scroll-lock="1"],
    html[data-vf-scroll-lock="1"] body {
      overflow: hidden !important;
      overscroll-behavior: none !important;
    }

    [data-vf-hide-ambient="1"] #cinematics,
    [data-vf-hide-ambient="1"] .ytp-cinematics-container,
    [data-vf-hide-ambient="1"] .ytm-cinematics-container {
      opacity: 0 !important;
      pointer-events: none !important;
    }
  `;

  const UI_CSS = `
    :host {
      color-scheme: dark;
      display: block;
      font: 13px/1.4 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #f1f5f9;
      pointer-events: none;
    }
    [hidden] { display: none !important; }
    * { box-sizing: border-box; }
    button, input, textarea { font: inherit; color: inherit; }

    #toggle {
      position: relative;
      pointer-events: auto;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 3px;
      min-width: 48px;
      height: 32px;
      padding: 0 11px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.26);
      background: rgba(15, 20, 28, 0.78);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      color: #f8fafc;
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.2px;
      cursor: pointer;
      touch-action: none;
      user-select: none;
      -webkit-user-select: none;
      -webkit-touch-callout: none;
      -webkit-tap-highlight-color: transparent;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.45);
      transition: opacity 0.28s ease, transform 0.12s ease, border-color 0.12s ease, box-shadow 0.12s ease;
    }
    /* 扩大隐形触控热区 +10px，解决手机端感觉“没点上去”的问题 */
    #toggle::before {
      content: '';
      position: absolute;
      inset: -10px;
      border-radius: 999px;
      background: transparent;
    }
    #toggle[data-dim="1"] { opacity: 0.34; }
    #toggle[data-pressed="1"] {
      opacity: 1 !important;
      transform: scale(0.95);
      border-color: rgba(255, 255, 255, 0.65);
    }
    #toggle[data-dragging="1"] {
      opacity: 1 !important;
      transform: scale(1.14);
      border-color: #60a5fa;
      background: rgba(37, 99, 235, 0.94);
      box-shadow: 0 0 0 4px rgba(96, 165, 250, 0.3), 0 8px 20px rgba(0, 0, 0, 0.55);
      cursor: grabbing;
    }

    #hud {
      pointer-events: none;
      position: fixed;
      top: 16px;
      left: 50%;
      transform: translateX(-50%);
      padding: 5px 14px;
      border-radius: 999px;
      background: rgba(12, 16, 22, 0.88);
      border: 1px solid rgba(148, 163, 184, 0.3);
      color: #f8fafc;
      font-size: 12.5px;
      font-weight: 600;
      white-space: nowrap;
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.48);
      z-index: 2147483647;
    }

    #panel {
      pointer-events: auto;
      position: absolute;
      width: min(304px, var(--panel-w, 86vw));
      max-height: var(--panel-h, 76vh);
      overflow-y: auto;
      overscroll-behavior: contain;
      background: rgba(16, 20, 28, 0.95);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      border: 1px solid rgba(148, 163, 184, 0.26);
      border-radius: 14px;
      padding: 10px 11px;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.65);
    }
    #panel[data-ax="right"] { right: 0; left: auto; }
    #panel[data-ax="left"]  { left: 0; right: auto; }
    #panel[data-ay="down"]  { top: calc(100% + 8px); bottom: auto; }
    #panel[data-ay="up"]    { bottom: calc(100% + 8px); top: auto; }

    :host([data-docked]) { pointer-events: auto; flex: 0 0 auto; align-self: center; position: relative; }
    :host([data-docked]) #panel { right: 0; left: auto; bottom: calc(100% + 8px); top: auto; }

    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      margin-bottom: 8px;
    }
    .title {
      font-size: 13px;
      font-weight: 700;
      color: #f8fafc;
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .tag {
      font-size: 10.5px;
      font-weight: 500;
      color: #94a3b8;
      background: rgba(148, 163, 184, 0.14);
      padding: 1px 6px;
      border-radius: 999px;
    }
    .head-actions { display: flex; align-items: center; gap: 4px; }

    .modes {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 5px;
      margin-bottom: 8px;
    }

    .row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 7px; }
    .row.between { justify-content: space-between; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 8px; }
    .bar5 { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; margin-top: 8px; }

    button.btn {
      min-height: 32px;
      padding: 4px 6px;
      border-radius: 9px;
      border: 1px solid rgba(148, 163, 184, 0.24);
      background: rgba(36, 44, 58, 0.85);
      color: #e2e8f0;
      font-size: 11.5px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      -webkit-tap-highlight-color: transparent;
      transition: background 0.12s ease, border-color 0.12s ease;
    }
    button.btn:active { background: #334155; transform: scale(0.97); }
    button.btn[data-active="1"] {
      background: #2563eb;
      border-color: #60a5fa;
      color: #ffffff;
      font-weight: 600;
    }
    button.btn.ghost {
      background: rgba(255, 255, 255, 0.06);
      border-color: rgba(255, 255, 255, 0.12);
    }
    button.btn.sm { min-height: 26px; padding: 2px 8px; font-size: 11.5px; border-radius: 7px; }
    button.btn.danger {
      background: rgba(127, 29, 29, 0.65);
      border-color: rgba(248, 113, 113, 0.55);
      color: #fecaca;
      width: 100%;
    }
    button.btn:disabled { opacity: 0.42; pointer-events: none; }

    .slider-row {
      display: grid;
      grid-template-columns: 2.8em 1fr 3.6em;
      align-items: center;
      gap: 6px;
      margin: 4px 0;
      font-size: 12px;
      color: #cbd5e1;
    }
    .slider-row input[type="range"] {
      width: 100%;
      height: 26px;
      margin: 0;
      accent-color: #3b82f6;
    }
    button.val-pill {
      min-height: 24px;
      padding: 1px 4px;
      border-radius: 6px;
      border: 1px solid rgba(148, 163, 184, 0.22);
      background: rgba(15, 23, 42, 0.65);
      color: #e2e8f0;
      font-size: 11.5px;
      font-variant-numeric: tabular-nums;
      text-align: center;
      cursor: pointer;
    }
    button.val-pill:active { background: #1e293b; }

    .subbox {
      margin-top: 7px;
      padding-top: 7px;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
    }

    .switch {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 5px 2px;
      font-size: 12px;
      color: #e2e8f0;
      cursor: pointer;
    }
    .switch input {
      width: 18px;
      height: 18px;
      margin: 0;
      flex: 0 0 auto;
      accent-color: #3b82f6;
    }
    .hint {
      font-size: 11px;
      color: #94a3b8;
      margin: 4px 0 2px;
      line-height: 1.4;
    }

    #pad {
      height: 72px;
      margin-top: 6px;
      padding: 8px;
      border: 1px dashed rgba(96, 165, 250, 0.65);
      border-radius: 10px;
      background: rgba(30, 41, 59, 0.62);
      display: grid;
      place-items: center;
      text-align: center;
      color: #cbd5e1;
      font-size: 11.5px;
      touch-action: none;
      user-select: none;
    }

    #report {
      display: block;
      width: 100%;
      min-height: 155px;
      margin-top: 6px;
      padding: 7px;
      border-radius: 9px;
      border: 1px solid rgba(148, 163, 184, 0.28);
      background: #0a0f16;
      color: #dbeafe;
      font: 11px/1.45 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      resize: vertical;
      white-space: pre;
    }

    #notice {
      margin: 7px 0 0;
      padding: 6px 8px;
      border-radius: 8px;
      background: rgba(30, 58, 138, 0.35);
      border: 1px solid rgba(96, 165, 250, 0.28);
      color: #bfdbfe;
      font-size: 11.5px;
      line-height: 1.4;
      overflow-wrap: anywhere;
    }
    #notice[data-warn="1"] {
      background: rgba(120, 53, 15, 0.44);
      border-color: rgba(251, 191, 36, 0.42);
      color: #fde68a;
    }
  `;

  // ==================== 懒启动控制器 ====================
  let engineActivated = false;
  let engineScheduleUpdate = null;

  function ensureEngineActivated() {
    if (engineActivated || isHostDisabled()) return;
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', guard('延迟启动核心引擎', ensureEngineActivated), { once: true });
      return;
    }
    engineActivated = true;
    startEngine();
  }

  // ==================== 核心引擎 ====================
  function startEngine() {
    if (prefs.cutoutCover) startViewportMetaGuard();

    const styleEl = document.createElement('style');
    styleEl.setAttribute(ATTR_PREFIX + 'style', VERSION);
    styleEl.textContent = PAGE_CSS;
    (document.head || html).appendChild(styleEl);

    const safeProbe = document.createElement('div');
    safeProbe.setAttribute('aria-hidden', 'true');
    safeProbe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;inset:0 auto auto 0;width:0;height:0;';
    for (const s of SIDES) {
      safeProbe.style.setProperty(`padding-${s}`, `env(safe-area-inset-${s}, 0px)`);
    }
    html.appendChild(safeProbe);

    // ==================== 构建 Top-Layer 永不消失 Shadow DOM UI ====================
    const host = document.createElement('div');
    host.setAttribute(ATTR_PREFIX + 'ui', '');
    const supportsPopover = typeof host.showPopover === 'function';
    if (supportsPopover) host.setAttribute('popover', 'manual');

    const shadow = host.attachShadow({ mode: 'open' });
    const uiStyle = document.createElement('style');
    uiStyle.textContent = UI_CSS;
    shadow.appendChild(uiStyle);

    function el(tag, attrs = {}, ...kids) {
      const node = document.createElement(tag);
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== null && v !== undefined) node.setAttribute(k, String(v));
      }
      for (const kid of kids) {
        if (kid !== null && kid !== undefined) node.append(kid);
      }
      return node;
    }

    const btn = (id, text, cls = 'btn', attrs = {}) => el('button', { type: 'button', id, class: cls, ...attrs }, text);
    const sliderRow = (id, label, min, max, resetTitle) =>
      el('div', { class: 'slider-row' },
        el('span', {}, label),
        el('input', { type: 'range', id, min, max, step: '1' }),
        el('button', { type: 'button', id: id + 'Out', class: 'val-pill', title: resetTitle }, '')
      );
    const switchRow = (id, text) =>
      el('label', { class: 'switch' }, el('span', {}, text), el('input', { type: 'checkbox', id }));

    const posDrawer = el('div', { id: 'posDrawer', class: 'subbox', hidden: '' },
      sliderRow('x', '水平', -100, 100, '点击回中 0%'),
      sliderRow('y', '垂直', -100, 100, '点击回中 0%'),
      el('div', { id: 'pad' }, '双指捏合缩放 · 单指平移画面 · 双击恢复默认')
    );

    const mainView = el('div', { id: 'viewMain' },
      el('div', { id: 'altFullRow', class: 'grid2' },
        btn('playerFull', '播放器全屏', 'btn ghost'),
        btn('cssFull', 'CSS 全屏', 'btn ghost')
      ),
      el('div', { id: 'exitAltRow', class: 'row', hidden: '' },
        btn('exitAlt', '退出脚本全屏', 'btn danger')
      ),
      el('div', { class: 'modes' },
        btn('mode-auto', '智能'),
        btn('mode-cover', '填充'),
        btn('mode-contain', '原始'),
        btn('mode-stretch', '拉伸')
      ),
      sliderRow('zoom', '缩放', 100, 250, '点击恢复 100%'),
      posDrawer,
      el('div', { class: 'bar5' },
        btn('toggleRotate', '横屏', 'btn ghost'),
        btn('togglePos', '位置', 'btn ghost'),
        btn('openAdv', '高级', 'btn ghost'),
        btn('openDiag', '诊断', 'btn ghost'),
        btn('resetAll', '重置', 'btn ghost')
      )
    );

    const advView = el('div', { id: 'viewAdv', hidden: '' },
      switchRow('repair', '启用全屏比例自动修复'),
      switchRow('autoLandscape', '横屏片源全屏自动横屏'),
      switchRow('upgradeVideoFs', '拦截原生视频全屏（保留悬浮UI）'),
      switchRow('cutoutCover', '挖孔区延展 (viewport-fit=cover)'),
      switchRow('safeBalance', '对称留出安全区（避开挖孔居中）'),
      switchRow('directPinch', '屏幕直接双指捏合缩放'),
      switchRow('bars', '自动检测并裁切内嵌黑边'),
      switchRow('fullscreenOnlyUI', '仅在全屏时显示悬浮球'),
      switchRow('disableSite', `在此网站停用 (${CURRENT_HOST})`),
      el('p', { class: 'hint' }, '提示：长按悬浮球可自由拖动，横竖屏位置全局分别记忆；遇竖屏全屏点“横屏”一键旋转。'),
      el('div', { class: 'row between' },
        btn('resetPos', '悬浮球归位', 'btn ghost sm'),
        btn('backFromAdv', '返回', 'btn sm')
      )
    );

    const diagView = el('div', { id: 'viewDiag', hidden: '' },
      el('div', { class: 'row between' },
        btn('backFromDiag', '返回', 'btn ghost sm'),
        el('div', { class: 'head-actions' },
          btn('refreshDiag', '刷新', 'btn ghost sm'),
          btn('copyDiag', '复制 JSON', 'btn sm', { 'data-active': '1' })
        )
      ),
      el('textarea', { id: 'report', rows: '9', readonly: '', spellcheck: 'false' })
    );

    const toggleBtn = el('button', {
      type: 'button',
      id: 'toggle',
      'aria-label': `${APP_NAME}（短按开关，长按拖动）`,
      'aria-expanded': 'false'
    }, '填充');

    const hudEl = el('div', { id: 'hud', hidden: '' });

    const panelEl = el('section', {
      id: 'panel',
      hidden: '',
      'data-ax': 'right',
      'data-ay': 'down',
      'aria-label': `${APP_NAME}控制面板`
    },
      el('div', { class: 'head' },
        el('div', { class: 'title' }, APP_NAME, el('span', { class: 'tag' }, 'v' + VERSION)),
        el('div', { class: 'head-actions' },
          btn('closePanel', '✕', 'btn ghost sm', { 'aria-label': '关闭面板' })
        )
      ),
      mainView,
      advView,
      diagView,
      el('p', { id: 'notice', role: 'status', hidden: '' })
    );

    shadow.append(toggleBtn, panelEl, hudEl);
    const $ = id => shadow.getElementById(id);

    // ==================== 运行时状态 ====================
    const vv = window.visualViewport || null;
    const mqLandscape = window.matchMedia('(orientation: landscape)');
    const mqFinePointer = window.matchMedia('(pointer: fine)');

    let binding = null;
    let chainNodes = [];
    let savedInlineStyles = new Map();
    let patchedMedia = null;
    let isWritingStyles = false;
    let ambientRoot = null;
    let nativeFitVideo = null;
    let nativeVideoFs = null;
    let ownedFullscreen = null;
    let pendingFullscreen = null;
    let expanded = null;
    let cssRotatedRoot = null; // 当前启用 CSS 90° 强制横屏的节点
    let activeMode = 'inline';
    let lastFullscreen = null;
    let layoutState = null;
    let lastFsSnapshot = null;
    let lastFsSnapTime = -Infinity;
    let currentRoute = '';
    let lastMediaKey = '';
    let rafId = 0;
    let settleTimers = [];
    let dimTimer = 0;
    let hudTimer = 0;
    let needDiscover = true;
    let needWatch = true;
    let suspended = false;
    let statusMsg = '';
    let statusWarn = false;
    let beforeBaseline = null;
    let beforeBaselineKey = '';
    let uiInTopLayer = false;

    let barState = { crop: ZERO_BOX, pending: null, streak: 0, lastAt: -Infinity, status: '未启用', blocked: false };
    let sampleCanvas = null;
    let sampleCtx = null;

    const drag = {
      pointerId: null,
      timer: 0,
      active: false,
      movedDist: 0,
      downAt: 0,
      startClientX: 0,
      startClientY: 0,
      originLeft: 0,
      originTop: 0,
      lastLeft: 0,
      lastTop: 0,
      area: null,
      suppressClickUntil: 0
    };

    function showHud(text, duration = 1100) {
      hudEl.textContent = text;
      hudEl.hidden = false;
      clearTimeout(hudTimer);
      hudTimer = setTimeout(() => { hudEl.hidden = true; }, duration);
    }

    function bumpToggleVisibility() {
      toggleBtn.removeAttribute('data-dim');
      clearTimeout(dimTimer);
      if (panelEl.hidden && !drag.active) {
        dimTimer = setTimeout(() => {
          if (panelEl.hidden && !drag.active) toggleBtn.setAttribute('data-dim', '1');
        }, 3000);
      }
    }

    function clearSettleTimers() {
      for (const id of settleTimers) clearTimeout(id);
      settleTimers = [];
    }

    function scheduleSettle(repromoteUI = false) {
      clearSettleTimers();
      for (const delay of [100, 320]) {
        settleTimers.push(setTimeout(guard('延迟稳定校准', () => {
          if (repromoteUI) promoteUIToTopLayer(true);
          scheduleUpdate(false);
        }), delay));
      }
    }

    function scheduleUpdate(discover = false) {
      if (suspended) return;
      if (discover) needDiscover = true;
      if (rafId) return;
      rafId = requestAnimationFrame(guard('主布局循环', () => {
        rafId = 0;
        update();
      }));
    }
    engineScheduleUpdate = scheduleUpdate;

    function listen(target, event, ctx, handler, opts) {
      target?.addEventListener(event, guard(ctx, handler), opts);
    }

    // ==================== 视口 / 安全区 / 路由 ====================
    function getSafeArea() {
      const cs = getComputedStyle(safeProbe);
      return {
        top: parseFloat(cs.paddingTop) || 0,
        right: parseFloat(cs.paddingRight) || 0,
        bottom: parseFloat(cs.paddingBottom) || 0,
        left: parseFloat(cs.paddingLeft) || 0
      };
    }

    function getViewport() {
      if (vv && vv.width > 0 && vv.height > 0) {
        return box(vv.offsetLeft, vv.offsetTop, vv.width, vv.height);
      }
      return box(0, 0, html.clientWidth || window.innerWidth, html.clientHeight || window.innerHeight);
    }

    function getRoute() {
      return location.pathname + location.search;
    }

    function describeEl(node) {
      if (!node) return null;
      const tag = node.localName || node.tagName?.toLowerCase() || 'el';
      const id = node.id ? `#${node.id}` : '';
      const cls = typeof node.className === 'string' && node.className.trim()
        ? '.' + node.className.trim().split(/\s+/).slice(0, 2).join('.')
        : '';
      return `${tag}${id}${cls}`;
    }

    // ==================== Top-Layer Popover 提升（让 UI 在全屏下永不消失！） ====================
    let popoverFallbackParent = null;

    function promoteUIToTopLayer(forceReopen = false) {
      if (!supportsPopover || host.hasAttribute('data-docked') || !host.isConnected) {
        uiInTopLayer = false;
        return;
      }
      if (!forceReopen && popoverFallbackParent === host.parentElement) return;
      try {
        if (!host.hasAttribute('popover')) host.setAttribute('popover', 'manual');
        const isOpen = host.matches(':popover-open');
        if (forceReopen && isOpen) {
          host.hidePopover();
        }
        if (!host.matches(':popover-open')) {
          host.showPopover();
        }
        uiInTopLayer = host.matches(':popover-open');
      } catch {
        uiInTopLayer = false;
      }
      popoverFallbackParent = uiInTopLayer ? null : host.parentElement;
      // Without this attribute, the normal fixed-position host stays visible if Popover fails.
      if (!uiInTopLayer) host.removeAttribute('popover');
    }

    function hideUITopLayer() {
      if (!supportsPopover) return;
      try {
        if (host.matches(':popover-open')) host.hidePopover();
      } catch {}
      uiInTopLayer = false;
    }

    // ==================== CSS 90° 强制横屏引擎 ====================
    function clearCssRotation() {
      if (!cssRotatedRoot) return;
      const node = cssRotatedRoot;
      cssRotatedRoot = null;
      node.removeAttribute(ATTR_PREFIX + 'rotated');
      node.style.removeProperty('--vf-rot-w');
      node.style.removeProperty('--vf-rot-h');
      if (!expanded) html.removeAttribute(ATTR_PREFIX + 'scroll-lock');
    }

    function updateCssRotationBox(view) {
      if (!cssRotatedRoot) return;
      setStyle(cssRotatedRoot, '--vf-rot-w', px(view.h));
      setStyle(cssRotatedRoot, '--vf-rot-h', px(view.w));
    }

    function enableCssRotation() {
      if (!binding) return;
      const full = getDeepFullscreenEl();
      const target = full && full !== binding.video && containsCrossShadow(full, binding.video)
        ? full
        : expanded?.root || (binding.shell === document.body || binding.shell === html
          ? binding.video.parentElement || binding.video
          : binding.shell);
      if (cssRotatedRoot && cssRotatedRoot !== target) clearCssRotation();
      cssRotatedRoot = target;
      cssRotatedRoot.setAttribute(ATTR_PREFIX + 'rotated', '90');
      html.setAttribute(ATTR_PREFIX + 'scroll-lock', '1');
      updateCssRotationBox(getViewport());
    }

    async function handleRotateButtonClick() {
      if (!binding) return;
      const view = getViewport();

      // 若当前正处于 CSS 强制横屏，点击则恢复正常
      if (cssRotatedRoot) {
        clearCssRotation();
        showHud('已退出强制横屏');
        scheduleUpdate(false);
        return;
      }

      // 若当前已经是硬件横屏，尝试翻转 180° 或解锁回竖屏
      if (view.w > view.h) {
        try {
          const ori = PAGE_WIN.screen?.orientation || screen.orientation;
          if (ori && typeof ori.lock === 'function') {
            const nextType = ori.type === 'landscape-primary' ? 'landscape-secondary' : 'landscape-primary';
            await ori.lock(nextType);
            hookStats.orientationLocked = true;
            showHud('已旋转 180°');
            scheduleSettle(true);
            return;
          }
        } catch {}
        unlockOrientationHardware();
        showHud('已解除方向锁定');
        return;
      }

      // 当前是竖屏：优先尝试硬件横屏锁（在原生全屏下最丝滑），失败则无缝切换 CSS 90° 强制横屏！
      const full = getDeepFullscreenEl();
      if (full || hostReportedFullscreen) {
        const locked = await lockLandscapeHardware('manual-btn');
        if (locked) {
          showHud('已切换硬件横屏');
          scheduleSettle(true);
          return;
        }
      }

      // 硬件锁不可用或当前在普通页面/网页全屏 -> 启用 CSS 90° 强制横屏！
      enableCssRotation();
      setPanelOpen(false);
      showHud('已强制横屏 90°（再点“横屏”恢复）', 1500);
      scheduleUpdate(false);
    }

    // ==================== 悬浮球位置与智能防出界翻转（统一固定视口坐标，绝不跑丢！） ====================
    function getPosBucket(view) {
      return view.w >= view.h ? 'land' : 'port';
    }

    function getDragBounds(safe, view) {
      const bw = toggleBtn.offsetWidth || 48;
      const bh = toggleBtn.offsetHeight || 32;
      const marginX = 14;
      const marginY = 10;
      const minX = safe.left + marginX;
      const maxX = Math.max(minX, view.w - safe.right - bw - marginX);
      const minY = safe.top + marginY;
      const maxY = Math.max(minY, view.h - safe.bottom - bh - marginY);
      return { minX, maxX, minY, maxY, bw, bh };
    }

    function syncPanelAnchor(view, safe) {
      if (host.hasAttribute('data-docked')) return;
      const btnRect = bounds(toggleBtn);
      if (!btnRect) return;

      const cx = btnRect.x + btnRect.w / 2;
      const cy = btnRect.y + btnRect.h / 2;
      const openLeft = cx >= view.x + view.w / 2;
      const openUp = cy >= view.y + view.h * 0.55;

      panelEl.setAttribute('data-ax', openLeft ? 'right' : 'left');
      panelEl.setAttribute('data-ay', openUp ? 'up' : 'down');

      const availW = openLeft
        ? (btnRect.x + btnRect.w) - (view.x + safe.left + 10)
        : (view.x + view.w - safe.right - 10) - btnRect.x;
      const availH = openUp
        ? btnRect.y - (view.y + safe.top + 14)
        : (view.y + view.h - safe.bottom - 14) - (btnRect.y + btnRect.h);

      setStyle(host, '--panel-w', px(clamp(availW, 216, 312)));
      setStyle(host, '--panel-h', px(clamp(availH, 150, view.h - 28)));
    }

    function applyFloatingPosition(safe, view) {
      const b = getDragBounds(safe, view);
      const bucket = getPosBucket(view);
      const saved = prefs.pos[bucket] || DEFAULT_POS[bucket];
      const left = b.minX + (b.maxX - b.minX) * saved.rx;
      const top = b.minY + (b.maxY - b.minY) * saved.ry;

      setImpStyle(host, 'position', 'fixed');
      setImpStyle(host, 'z-index', '2147483647');
      setImpStyle(host, 'left', px(left));
      setImpStyle(host, 'top', px(top));
      setImpStyle(host, 'right', 'auto');
      setImpStyle(host, 'bottom', 'auto');
      syncPanelAnchor(view, safe);
    }

    // ==================== 悬浮球高可靠拖动引擎（长按 + 直接拖双通道 + Window Capture 兜底） ====================
    function cancelDragTimer() {
      if (drag.timer) {
        clearTimeout(drag.timer);
        drag.timer = 0;
      }
    }

    function activateFloatingDrag(showTip = true) {
      if (drag.active || drag.pointerId === null) return;
      cancelDragTimer();
      drag.active = true;
      if (!panelEl.hidden) setPanelOpen(false);
      toggleBtn.removeAttribute('data-pressed');
      toggleBtn.setAttribute('data-dragging', '1');
      buzz(18);
      if (showTip) showHud('拖动悬浮球到顺手的位置', 850);
    }

    function finishFloatingPointer(commit, isTapCandidate) {
      cancelDragTimer();
      const wasActive = drag.active;
      const pid = drag.pointerId;
      const moved = drag.movedDist;
      drag.pointerId = null;
      drag.active = false;
      drag.movedDist = 0;

      if (pid !== null && toggleBtn.hasPointerCapture?.(pid)) {
        try { toggleBtn.releasePointerCapture(pid); } catch {}
      }
      toggleBtn.removeAttribute('data-pressed');
      toggleBtn.removeAttribute('data-dragging');

      if (wasActive) {
        drag.suppressClickUntil = performance.now() + 420;
        if (commit && drag.area) {
          const b = drag.area;
          let finalLeft = clamp(drag.lastLeft, b.minX, b.maxX);
          let finalTop = clamp(drag.lastTop, b.minY, b.maxY);
          if (finalLeft - b.minX < 18) finalLeft = b.minX;
          else if (b.maxX - finalLeft < 18) finalLeft = b.maxX;
          if (finalTop - b.minY < 16) finalTop = b.minY;
          else if (b.maxY - finalTop < 16) finalTop = b.maxY;

          setImpStyle(host, 'left', px(finalLeft));
          setImpStyle(host, 'top', px(finalTop));

          const spanX = Math.max(1, b.maxX - b.minX);
          const spanY = Math.max(1, b.maxY - b.minY);
          const view = getViewport();
          const bucket = getPosBucket(view);
          prefs.pos = {
            ...prefs.pos,
            [bucket]: {
              rx: clamp((finalLeft - b.minX) / spanX, 0, 1),
              ry: clamp((finalTop - b.minY) / spanY, 0, 1)
            }
          };
          savePrefs();
          syncPanelAnchor(view, getSafeArea());
        }
        bumpToggleVisibility();
        return;
      }

      // 轻点（未触发拖动且位移很小）直接零延迟切换面板，不依赖易被吞掉的合成 click
      if (isTapCandidate && moved < 14) {
        drag.suppressClickUntil = performance.now() + 420;
        setPanelOpen(panelEl.hidden);
      } else {
        bumpToggleVisibility();
      }
    }

    listen(toggleBtn, 'contextmenu', '禁止长按菜单', e => {
      e.preventDefault();
      e.stopPropagation();
    });

    // 阻止浏览器把悬浮球上的触控误判为滚动/长按选中从而触发 pointercancel
    listen(toggleBtn, 'touchstart', '锁定悬浮球触控', e => {
      if (host.hasAttribute('data-docked')) return;
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
    }, { passive: false });

    listen(toggleBtn, 'pointerdown', '悬浮球按下', e => {
      if (host.hasAttribute('data-docked')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      e.stopPropagation();
      bumpToggleVisibility();
      cancelDragTimer();

      drag.pointerId = e.pointerId;
      drag.active = false;
      drag.movedDist = 0;
      drag.downAt = performance.now();
      drag.startClientX = e.clientX;
      drag.startClientY = e.clientY;

      // 立即给按压视觉反馈 + 同步申请指针捕获（绝不拖到 setTimeout 里）
      toggleBtn.setAttribute('data-pressed', '1');
      try { toggleBtn.setPointerCapture?.(e.pointerId); } catch {}

      const view = getViewport();
      const safe = getSafeArea();
      const area = getDragBounds(safe, view);
      const curRect = bounds(host);
      const curLeft = parseFloat(host.style.left);
      const curTop = parseFloat(host.style.top);

      drag.area = area;
      drag.originLeft = Number.isFinite(curLeft) ? curLeft : (curRect ? curRect.x : area.maxX);
      drag.originTop = Number.isFinite(curTop) ? curTop : (curRect ? curRect.y : area.minY);
      drag.lastLeft = drag.originLeft;
      drag.lastTop = drag.originTop;

      // 通道 1：长按 200ms 震动激活拖动（不因轻微手抖取消！）
      drag.timer = setTimeout(guard('激活长按拖动', () => {
        drag.timer = 0;
        if (drag.pointerId !== e.pointerId) return;
        activateFloatingDrag(true);
      }), 200);
    });

    // 挂载在 window capture 阶段，即使底层指针捕获意外丢失也绝不会断拖！
    listen(window, 'pointermove', '悬浮球全局拖动', e => {
      if (drag.pointerId === null || e.pointerId !== drag.pointerId) return;
      const dx = e.clientX - drag.startClientX;
      const dy = e.clientY - drag.startClientY;
      const dist = Math.hypot(dx, dy);
      if (dist > drag.movedDist) drag.movedDist = dist;

      // 通道 2：按住悬浮球直接拖动超过 14px，立刻丝滑进入拖动模式，不必傻等 200ms
      if (!drag.active) {
        if (dist >= 14) {
          activateFloatingDrag(false);
        } else {
          return;
        }
      }

      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      const b = drag.area;
      const nextLeft = clamp(drag.originLeft + dx, b.minX, b.maxX);
      const nextTop = clamp(drag.originTop + dy, b.minY, b.maxY);
      drag.lastLeft = nextLeft;
      drag.lastTop = nextTop;
      setImpStyle(host, 'left', px(nextLeft));
      setImpStyle(host, 'top', px(nextTop));
    }, { capture: true, passive: false });

    listen(window, 'pointerup', '悬浮球全局松开', e => {
      if (drag.pointerId === null || e.pointerId !== drag.pointerId) return;
      finishFloatingPointer(true, true);
    }, { capture: true });

    listen(window, 'pointercancel', '悬浮球全局取消', e => {
      if (drag.pointerId === null || e.pointerId !== drag.pointerId) return;
      finishFloatingPointer(drag.active, false);
    }, { capture: true });

    // ==================== 全网通用内联 !important 渲染引擎 ====================
    function rememberInlineStyle(node) {
      if (node && !savedInlineStyles.has(node)) {
        savedInlineStyles.set(node, node.getAttribute('style'));
      }
    }

    function restoreInlineStyle(node) {
      if (!node || !savedInlineStyles.has(node)) return;
      const prev = savedInlineStyles.get(node);
      savedInlineStyles.delete(node);
      isWritingStyles = true;
      try {
        if (prev === null) node.removeAttribute('style');
        else node.setAttribute('style', prev);
      } finally {
        isWritingStyles = false;
      }
    }

    function clearNativeFit() {
      if (nativeFitVideo) {
        nativeFitVideo.removeAttribute(ATTR_PREFIX + 'native-fit');
        restoreInlineStyle(nativeFitVideo);
        nativeFitVideo = null;
      }
    }

    function setNativeFit(video, fit) {
      if (nativeFitVideo && nativeFitVideo !== video) {
        nativeFitVideo.removeAttribute(ATTR_PREFIX + 'native-fit');
        restoreInlineStyle(nativeFitVideo);
      }
      nativeFitVideo = video || null;
      if (video && fit) {
        if (video.getAttribute(ATTR_PREFIX + 'native-fit') !== fit) {
          video.setAttribute(ATTR_PREFIX + 'native-fit', fit);
        }
        isWritingStyles = true;
        try {
          rememberInlineStyle(video);
          setImpStyle(video, 'object-fit', fit);
          setImpStyle(video, 'object-position', '50% 50%');
          setImpStyle(video, 'width', '100%');
          setImpStyle(video, 'height', '100%');
        } finally {
          isWritingStyles = false;
        }
      }
    }

    function clearPatch() {
      isWritingStyles = true;
      try {
        if (patchedMedia) {
          patchedMedia.removeAttribute(ATTR_PREFIX + 'active');
          restoreInlineStyle(patchedMedia);
          patchedMedia = null;
        }
        for (const n of chainNodes) {
          n.removeAttribute(ATTR_PREFIX + 'chain');
          restoreInlineStyle(n);
        }
        chainNodes = [];
        for (const node of [...savedInlineStyles.keys()]) {
          restoreInlineStyle(node);
        }
        if (ambientRoot) {
          ambientRoot.removeAttribute(ATTR_PREFIX + 'hide-ambient');
          ambientRoot = null;
        }
      } finally {
        isWritingStyles = false;
      }
    }

    // 无损式容器链展开：只在容器真正锁死比例/尺寸不足时才展开，绝不破坏各站原生控件栏
    function shouldExpandWrapper(node, areaRoot, stage, isRotated) {
      if (!node || node === document.body || node === html || node === areaRoot) return false;
      if (node.matches?.(KNOWN_INNER_WRAPS)) return true;

      const areaIsWholeDoc = areaRoot === html || areaRoot === document.body;
      const r = bounds(node);
      const cs = getComputedStyle(node);
      const expW = isRotated ? stage.h : stage.w;
      const expH = isRotated ? stage.w : stage.h;
      const smallerThanStage = r && (r.w < expW - 3 || r.h < expH - 3);
      const hasAspectHack = cs.aspectRatio !== 'auto' ||
        parseFloat(cs.paddingTop) > 16 || parseFloat(cs.paddingBottom) > 16 ||
        cs.transform !== 'none' || cs.maxWidth !== 'none' || cs.maxHeight !== 'none';

      if (!areaIsWholeDoc) {
        return smallerThanStage || hasAspectHack || node === binding?.video?.parentElement;
      }
      if (node === binding?.video?.parentElement) return true;
      return (smallerThanStage || hasAspectHack) && node.children.length <= 6;
    }

    function applyChainNormalization(media, areaRoot, stage, isRotated) {
      const nextEntries = [];
      let cur = media.parentElement;
      let steps = 0;

      while (cur && cur !== document.body && cur !== html && steps < 10) {
        if (cur === areaRoot) {
          nextEntries.push([cur, 'shell']);
          break;
        }
        if (cur.matches?.(KNOWN_SHELLS) && !containsCrossShadow(areaRoot, cur)) {
          nextEntries.push([cur, 'shell']);
          break;
        }
        if (shouldExpandWrapper(cur, areaRoot, stage, isRotated)) {
          nextEntries.push([cur, 'inner']);
        }
        cur = cur.parentElement;
        steps++;
      }

      const nextSet = new Set(nextEntries.map(([node]) => node));
      for (const old of chainNodes) {
        if (!nextSet.has(old)) {
          old.removeAttribute(ATTR_PREFIX + 'chain');
          restoreInlineStyle(old);
        }
      }

      isWritingStyles = true;
      try {
        for (const [node, kind] of nextEntries) {
          if (node.getAttribute(ATTR_PREFIX + 'chain') !== kind) {
            node.setAttribute(ATTR_PREFIX + 'chain', kind);
          }
          rememberInlineStyle(node);
          if (kind === 'inner') {
            const nr = bounds(node);
            const expW = isRotated ? stage.h : stage.w;
            const expH = isRotated ? stage.w : stage.h;
            const needsAbs = !nr || nr.w < expW - 3 || nr.h < expH - 3 || node.matches?.(KNOWN_INNER_WRAPS);
            if (needsAbs) {
              setImpStyle(node, 'position', 'absolute');
              setImpStyle(node, 'left', '0px');
              setImpStyle(node, 'top', '0px');
              setImpStyle(node, 'right', '0px');
              setImpStyle(node, 'bottom', '0px');
            }
            setImpStyle(node, 'width', '100%');
            setImpStyle(node, 'height', '100%');
            setImpStyle(node, 'min-width', '0');
            setImpStyle(node, 'min-height', '0');
            setImpStyle(node, 'max-width', 'none');
            setImpStyle(node, 'max-height', 'none');
            setImpStyle(node, 'margin', '0');
            setImpStyle(node, 'padding', '0');
            setImpStyle(node, 'border', '0');
            setImpStyle(node, 'aspect-ratio', 'auto');
            setImpStyle(node, 'overflow', 'hidden');
            setImpStyle(node, 'transform', 'none');
          } else if (kind === 'shell') {
            setImpStyle(node, 'padding', '0');
            setImpStyle(node, 'overflow', 'hidden');
          }
        }
      } finally {
        isWritingStyles = false;
      }

      chainNodes = nextEntries.map(([node]) => node);
    }

    function applyVideoLayout(media, stage, rawArea, areaRoot, fitMode, isRotated) {
      if (patchedMedia && patchedMedia !== media) {
        patchedMedia.removeAttribute(ATTR_PREFIX + 'active');
        restoreInlineStyle(patchedMedia);
      }
      patchedMedia = media;
      applyChainNormalization(media, areaRoot, stage, isRotated);

      const hideAmbient = fitMode === 'cover' || fitMode === 'stretch' || prefs.zoom > 100;
      if (ambientRoot && ambientRoot !== areaRoot) {
        ambientRoot.removeAttribute(ATTR_PREFIX + 'hide-ambient');
        ambientRoot = null;
      }
      if (hideAmbient) {
        areaRoot.setAttribute(ATTR_PREFIX + 'hide-ambient', '1');
        ambientRoot = areaRoot;
      } else if (ambientRoot) {
        ambientRoot.removeAttribute(ATTR_PREFIX + 'hide-ambient');
        ambientRoot = null;
      }

      const { w: vidW, h: vidH } = getMediaSize(media);
      const cropActive = hasCrop(barState.crop);
      const stageEqualsRaw =
        Math.abs(stage.x - rawArea.x) < 1 &&
        Math.abs(stage.y - rawArea.y) < 1 &&
        Math.abs(stage.w - rawArea.w) < 1 &&
        Math.abs(stage.h - rawArea.h) < 1;

      const calc = computeGeometry(stage, vidW, vidH, barState.crop, prefs, fitMode);
      const useFastNative =
        prefs.zoom === 100 &&
        prefs.x === 0 &&
        prefs.y === 0 &&
        !cropActive &&
        !prefs.safeBalance &&
        stageEqualsRaw;

      // 在 CSS 90° 旋转模式下，局部参考坐标系原点即 (0, 0)
      const refRect = isRotated
        ? box(0, 0, stage.w, stage.h)
        : (bounds(media.offsetParent || media.parentElement || areaRoot) || rawArea);

      isWritingStyles = true;
      try {
        rememberInlineStyle(media);
        media.setAttribute(ATTR_PREFIX + 'active', useFastNative ? 'fast' : 'geom');

        setImpStyle(media, 'position', 'absolute');
        setImpStyle(media, 'min-width', '0');
        setImpStyle(media, 'min-height', '0');
        setImpStyle(media, 'max-width', 'none');
        setImpStyle(media, 'max-height', 'none');
        setImpStyle(media, 'margin', '0');
        setImpStyle(media, 'padding', '0');
        setImpStyle(media, 'border', '0');
        setImpStyle(media, 'box-sizing', 'border-box');
        setImpStyle(media, 'aspect-ratio', 'auto');
        setImpStyle(media, 'transform', 'none');
        setImpStyle(media, 'translate', 'none');
        setImpStyle(media, 'scale', 'none');
        setImpStyle(media, 'rotate', 'none');
        setImpStyle(media, 'zoom', '1');
        setImpStyle(media, 'transition', 'none');
        setImpStyle(media, 'object-position', '50% 50%');

        if (useFastNative) {
          const fitVal = NATIVE_FIT_MAP[fitMode] || 'contain';
          setImpStyle(media, 'left', '0px');
          setImpStyle(media, 'top', '0px');
          setImpStyle(media, 'right', '0px');
          setImpStyle(media, 'bottom', '0px');
          setImpStyle(media, 'width', '100%');
          setImpStyle(media, 'height', '100%');
          setImpStyle(media, 'object-fit', fitVal);
          setImpStyle(media, 'clip-path', 'none');
          return { path: `inline-gpu-${fitVal}${isRotated ? '-rot90' : ''}`, calc, refRect };
        }

        const dx = calc.image.x - refRect.x;
        const dy = calc.image.y - refRect.y;
        setImpStyle(media, 'left', px(dx));
        setImpStyle(media, 'top', px(dy));
        setImpStyle(media, 'right', 'auto');
        setImpStyle(media, 'bottom', 'auto');
        setImpStyle(media, 'width', px(calc.image.w));
        setImpStyle(media, 'height', px(calc.image.h));
        setImpStyle(media, 'object-fit', 'fill');

        if ((cropActive || prefs.safeBalance) && !isRotated) {
          const actualNow = bounds(media);
          const sizeMatches = actualNow &&
            Math.abs(actualNow.w - calc.image.w) <= 3 &&
            Math.abs(actualNow.h - calc.image.h) <= 3;
          if (sizeMatches) {
            const vis = intersect(stage, calc.visible);
            const clipVals = [
              Math.max(0, vis.y - calc.image.y),
              Math.max(0, calc.image.x + calc.image.w - (vis.x + vis.w)),
              Math.max(0, calc.image.y + calc.image.h - (vis.y + vis.h)),
              Math.max(0, vis.x - calc.image.x)
            ];
            setImpStyle(media, 'clip-path', clipVals.some(v => v > 0.5) ? `inset(${clipVals.map(px).join(' ')})` : 'none');
          } else {
            setImpStyle(media, 'clip-path', 'none');
          }
        } else {
          setImpStyle(media, 'clip-path', 'none');
        }

        return { path: `inline-precision-geometry${isRotated ? '-rot90' : ''}`, calc, refRect };
      } finally {
        isWritingStyles = false;
      }
    }

    // ==================== 替代全屏（CSS / Popover / Fullscreen API） ====================
    function updateExpandedBox(view) {
      if (!expanded) return;
      const r = expanded.root;
      setStyle(r, '--vf-exp-top', px(view.y));
      setStyle(r, '--vf-exp-left', px(view.x));
      setStyle(r, '--vf-exp-w', px(view.w));
      setStyle(r, '--vf-exp-h', px(view.h));
    }

    function closeExpanded() {
      clearCssRotation();
      if (!expanded) return;
      const { root, top, scroll, route } = expanded;
      expanded = null;
      if (top && root.matches?.(':popover-open')) {
        try { root.hidePopover(); } catch (e) { recordError('退出 Popover', e); }
      }
      if (top) root.removeAttribute('popover');
      root.removeAttribute(ATTR_PREFIX + 'expanded');
      html.removeAttribute(ATTR_PREFIX + 'scroll-lock');
      for (const k of ['top', 'left', 'w', 'h']) root.style.removeProperty(`--vf-exp-${k}`);
      if (!suspended && getRoute() === route) {
        window.scrollTo({ left: scroll.x, top: scroll.y, behavior: 'instant' });
      }
      scheduleUpdate(false);
    }

    function openCssFullscreen(reason) {
      if (!binding || getDeepFullscreenEl() || suspended || document.pictureInPictureElement) return;
      const root = binding.shell === document.body || binding.shell === html
        ? binding.video.parentElement || binding.video
        : binding.shell;
      if (expanded) closeExpanded();
      expanded = {
        root,
        top: false,
        reason,
        route: currentRoute,
        scroll: { x: window.scrollX, y: window.scrollY }
      };
      root.setAttribute(ATTR_PREFIX + 'expanded', '1');
      html.setAttribute(ATTR_PREFIX + 'scroll-lock', '1');
      updateExpandedBox(getViewport());
      if (typeof root.showPopover === 'function' && !root.hasAttribute('popover')) {
        root.setAttribute('popover', 'manual');
        try {
          root.showPopover();
          expanded.top = true;
        } catch (err) {
          root.removeAttribute('popover');
          recordError('Popover 顶层降级', err);
        }
      }
      // 如果在竖屏下对横屏视频点 CSS 全屏，顺手提升 UI 到最顶层
      promoteUIToTopLayer(true);
      setPanelOpen(false);
      scheduleUpdate(false);
    }

    function exitOwnFullscreen() {
      clearCssRotation();
      const target = ownedFullscreen || pendingFullscreen?.root;
      const full = getDeepFullscreenEl();
      if (!target || full !== target || typeof document.exitFullscreen !== 'function') return;
      try {
        Promise.resolve(document.exitFullscreen()).catch(err => recordError('退出脚本全屏', err));
      } catch (err) {
        recordError('退出脚本全屏', err);
      }
    }

    function launchPlayerFullscreen() {
      if (!binding || getDeepFullscreenEl() || pendingFullscreen) return;
      syncViewportMeta();
      const root = binding.shell === document.body || binding.shell === html
        ? binding.video.parentElement || binding.video
        : binding.shell;
      if (!root.requestFullscreen || document.fullscreenEnabled === false) {
        openCssFullscreen('Fullscreen API 不可用');
        return;
      }
      const req = { root, route: currentRoute };
      pendingFullscreen = req;
      const onFail = err => {
        if (pendingFullscreen === req) pendingFullscreen = null;
        recordError('请求播放器全屏失败', err);
        if (getRoute() === req.route && binding) {
          openCssFullscreen('原生全屏被拒，已切换 CSS 全屏');
        }
      };
      try {
        Promise.resolve(root.requestFullscreen({ navigationUI: 'hide' })).then(
          guard('进入播放器全屏', () => {
            if (pendingFullscreen === req) pendingFullscreen = null;
            if (getDeepFullscreenEl() === root) {
              ownedFullscreen = root;
              setPanelOpen(false);
              if (shouldAutoLandscapeForMedia(binding.video)) {
                lockLandscapeHardware('player-fs-btn');
              }
            }
            scheduleUpdate(true);
            scheduleSettle(true);
          }),
          guard('播放器全屏回退', onFail)
        );
      } catch (err) {
        onFail(err);
      }
    }

    // ==================== 内嵌黑边检测 ====================
    function resetBars() {
      barState = {
        crop: ZERO_BOX,
        pending: null,
        streak: 0,
        lastAt: -Infinity,
        status: prefs.bars ? '等待有效画面采样' : '未启用',
        blocked: false
      };
      if (!prefs.bars) {
        sampleCanvas = null;
        sampleCtx = null;
      }
    }

    function sampleEmbeddedBars(force = false) {
      if (!prefs.bars || !layoutState?.applied || document.hidden || barState.blocked || !binding) return;
      const { video } = binding;
      const { w: vidW, h: vidH } = getMediaSize(video);
      if (!vidW || !vidH) return;
      if (video.tagName === 'VIDEO' && (video.readyState < 2 || video.seeking || (video.paused && !force))) return;
      const now = performance.now();
      if (now - barState.lastAt < (force ? 350 : 1400)) return;
      barState.lastAt = now;
      try {
        if (!sampleCanvas) {
          sampleCanvas = document.createElement('canvas');
          sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
        }
        if (!sampleCtx) {
          barState.status = 'Canvas 2D 不可用';
          barState.blocked = true;
          return;
        }
        const ratio = vidW / vidH;
        const sw = Math.max(24, Math.round(128 * Math.min(1, ratio)));
        const sh = Math.max(24, Math.round(128 * Math.min(1, 1 / ratio)));
        if (sampleCanvas.width !== sw) sampleCanvas.width = sw;
        if (sampleCanvas.height !== sh) sampleCanvas.height = sh;
        sampleCtx.drawImage(video, 0, 0, sw, sh);
        const found = detectFrameBars(sampleCtx.getImageData(0, 0, sw, sh).data, sw, sh);
        if (!found) {
          barState.pending = null;
          barState.streak = 0;
          barState.status = '画面过暗，跳过本帧';
          return;
        }
        barState.streak = sameCrop(found, barState.pending) ? barState.streak + 1 : 1;
        barState.pending = found;
        const detected = hasCrop(found);
        barState.status = detected ? '已识别对称内嵌黑边' : '未发现对称内嵌黑边';
        if (barState.streak >= (detected ? 3 : 4) && !sameCrop(found, barState.crop)) {
          barState.crop = found;
          scheduleUpdate(false);
        }
      } catch (err) {
        sampleCanvas = null;
        sampleCtx = null;
        if (err.name === 'SecurityError') {
          barState.status = '受 CORS/DRM 限制无法读帧';
          barState.blocked = true;
        } else if (err.name === 'InvalidStateError') {
          barState.status = '视频帧暂未就绪';
        } else {
          barState.status = '采样异常已暂停';
          barState.blocked = true;
        }
        recordError('黑边采样', err);
      }
    }

    // ==================== 全网智能视频发现 ====================
    const resizeObserver = typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => { if (!isWritingStyles) scheduleUpdate(false); })
      : null;

    const pendingVisibility = new Set();
    const visibilityObserver = typeof IntersectionObserver === 'function'
      ? new IntersectionObserver((entries) => {
        if (!binding && entries.some((entry) => entry.isIntersecting)) scheduleUpdate(true);
      }, { threshold: [0, 0.15, 0.5] })
      : null;

    function watchForVisibleMedia(medias) {
      if (!visibilityObserver) return;
      const next = new Set(medias);
      for (const media of pendingVisibility) {
        if (!next.has(media)) {
          visibilityObserver.unobserve(media);
          pendingVisibility.delete(media);
        }
      }
      for (const media of next) {
        if (!pendingVisibility.has(media)) {
          visibilityObserver.observe(media);
          pendingVisibility.add(media);
        }
      }
    }

    const attrObserver = new MutationObserver(() => {
      if (!isWritingStyles) scheduleUpdate(false);
    });

    const videoStyleGuard = new MutationObserver(() => {
      if (isWritingStyles || !patchedMedia) return;
      scheduleUpdate(false);
    });

    const domDiscovery = new MutationObserver(records => {
      if (binding && (!binding.video.isConnected || !binding.shell.isConnected)) {
        scheduleUpdate(true);
        return;
      }
      for (const r of records) {
        if (r.target === host || host.contains(r.target)) continue;
        for (const n of [...r.addedNodes, ...r.removedNodes]) {
          if (n.nodeType === 1 && (n.tagName === 'VIDEO' || n.tagName === 'BWP-VIDEO' || n.querySelector?.('video, bwp-video'))) {
            scheduleUpdate(true);
            return;
          }
        }
      }
    });

    function resolvePlayerShell(media, full) {
      if (full && full !== media && full !== html && full !== document.body && containsCrossShadow(full, media)) {
        return full;
      }
      const known = closestCrossShadow(media, KNOWN_SHELLS);
      if (known && known !== document.body && known !== html) return known;

      const vr = bounds(media);
      let candidate = media.parentElement || media;
      let cur = media.parentElement;
      let steps = 0;
      while (cur && cur !== document.body && cur !== html && steps < 6) {
        const cr = bounds(cur);
        if (vr && cr && cr.w <= Math.max(vr.w * 1.45, vr.w + 80) && cr.h <= Math.max(vr.h * 1.45, vr.h + 100)) {
          candidate = cur;
        } else {
          break;
        }
        cur = cur.parentElement;
        steps++;
      }
      return candidate;
    }

    function isLikelyBackgroundLoop(media, shell) {
      if (media.tagName !== 'VIDEO') return false;
      if (media.controls) return false;
      if (shell && shell.matches?.(KNOWN_SHELLS)) return false;
      if (media.loop && media.muted && (!Number.isFinite(media.duration) || media.duration < 20)) {
        return true;
      }
      const cs = getComputedStyle(media);
      if (cs.pointerEvents === 'none' && media.muted && media.loop) return true;
      return false;
    }

    function isIframeFillingScreen(view) {
      if (IS_TOP_FRAME) return false;
      if (hostReportedFullscreen) return true;
      const screenLong = Math.max(screen.width, screen.height);
      const screenShort = Math.min(screen.width, screen.height);
      const viewLong = Math.max(view.w, view.h);
      const viewShort = Math.min(view.w, view.h);
      return screenLong > 0 && viewLong >= screenLong * 0.78 && viewShort >= screenShort * 0.75;
    }

    function findActiveBinding() {
      const full = getDeepFullscreenEl();
      const view = getViewport();
      const iframeFs = isIframeFillingScreen(view);
      const medias = collectMediaElements(document, 4);

      let best = null;
      let bestScore = -1;

      for (const media of medias) {
        if (media.closest?.('ytd-miniplayer, ytm-miniplayer')) continue;
        const inFull = Boolean(full && containsCrossShadow(full, media));
        const r = bounds(media);
        if (!r) continue;
        const vis = intersect(r, view);
        const visArea = vis.w * vis.h;

        if (!inFull && !iframeFs) {
          if (r.w < 120 || r.h < 68 || visArea < 5000) continue;
          const shellTest = resolvePlayerShell(media, full);
          if (isLikelyBackgroundLoop(media, shellTest)) continue;
        } else if (r.w * r.h <= 4 && media !== binding?.video && !inFull) {
          continue;
        }

        const shell = resolvePlayerShell(media, full);
        const player = closestCrossShadow(media, KNOWN_SHELLS) || shell;
        const { w: mw } = getMediaSize(media);
        const score =
          (inFull ? 1e12 : 0) +
          (iframeFs ? 5e11 : 0) +
          (!isMediaPaused(media) ? 1e9 : 0) +
          (mw > 0 ? 1e7 : 0) +
          Math.min(visArea || (r.w * r.h), 9e6);

        if (score > bestScore) {
          bestScore = score;
          best = { video: media, player, shell };
        }
      }
      watchForVisibleMedia(best ? [] : medias);
      return best;
    }

    function watchElements(full) {
      resizeObserver?.disconnect();
      attrObserver.disconnect();
      videoStyleGuard.disconnect();
      if (!binding) return;
      const targets = new Set([binding.player, binding.shell, binding.video.parentElement, full]);
      for (const t of targets) {
        if (!t || t === binding.video) continue;
        resizeObserver?.observe(t);
        attrObserver.observe(t, { attributes: true, attributeFilter: ['class', 'fullscreen'] });
      }
      videoStyleGuard.observe(binding.video, { attributes: true, attributeFilter: ['style'] });
    }

    // ==================== 全局捕获期双指捏合 & 放大平移引擎（绝不被播放器遮罩拦截） ====================
    let stageGesture = null;

    function isOwnUITouch(e) {
      const path = e.composedPath ? e.composedPath() : [];
      if (path.includes(host)) return true;
      const t = e.target;
      return Boolean(t && (t === host || host.contains(t)));
    }

    function isSinglePanControlTarget(target) {
      if (!target || target === host || host.contains(target)) return true;
      return Boolean(target.closest?.(CONTROLS_GUARD));
    }

    function canRunDirectGesture() {
      if (!prefs.directPinch || !binding || !panelEl.hidden || drag.active || drag.pointerId !== null) return false;
      return Boolean(layoutState?.applied || ['native', 'iframeFull', 'player', 'page', 'cssTop', 'css'].includes(activeMode));
    }

    function beginPinchGesture(touches) {
      const a = touches[0];
      const b = touches[1];
      if (!a || !b) return;
      const curFit = layoutState?.fitMode || resolveFitMode(prefs.mode, getViewport());
      stageGesture = {
        kind: 'pinch',
        dist0: Math.max(12, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
        zoom0: prefs.zoom,
        mode0: curFit,
        snappedDown: false,
        moved: false
      };
    }

    function installGlobalDirectGestures() {
      listen(window, 'touchstart', '全局双指手势开始', e => {
        if (!canRunDirectGesture() || isOwnUITouch(e)) return;

        if (e.touches.length === 2) {
          // 双指捏合：绝不因播放器透明遮罩/控件层而放弃，直接抢先接管并阻止浏览器原生页面缩放！
          beginPinchGesture(e.touches);
          if (e.cancelable) e.preventDefault();
          e.stopPropagation();
          return;
        }

        if (e.touches.length === 1 && prefs.zoom > 100) {
          const realTarget = e.composedPath?.()[0] || e.target;
          if (isSinglePanControlTarget(realTarget)) return;
          const view = getViewport();
          const t0 = e.touches[0];
          if (t0 && t0.clientY > view.y + view.h * 0.16 && t0.clientY < view.y + view.h * 0.82) {
            stageGesture = {
              kind: 'pan',
              startX: t0.clientX,
              startY: t0.clientY,
              x0: prefs.x,
              y0: prefs.y,
              moved: false
            };
          }
        }
      }, { capture: true, passive: false });

      listen(window, 'touchmove', '全局双指手势移动', e => {
        if (!canRunDirectGesture() || isOwnUITouch(e)) return;

        // 容错自动恢复：哪怕错过 touchstart（如三指误触抬起一指），只要移动中出现双指立刻接管！
        if (e.touches.length === 2 && stageGesture?.kind !== 'pinch') {
          beginPinchGesture(e.touches);
        }
        if (!stageGesture) return;

        if (stageGesture.kind === 'pinch' && e.touches.length === 2) {
          const a = e.touches[0];
          const b = e.touches[1];
          const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
          const ratio = dist / stageGesture.dist0;

          if (e.cancelable) e.preventDefault();
          e.stopPropagation();

          if (!stageGesture.moved && Math.abs(dist - stageGesture.dist0) < 6) return;
          stageGesture.moved = true;

          // 1. 原始比例下外扩：平滑切到“等比例填充”并自动重置基准，继续张开手指直接连贯放大 101%~250%！
          if (stageGesture.mode0 === 'contain') {
            if (stageGesture.zoom0 <= 102 && ratio >= 1.08) {
              applyPrefs({ mode: 'cover', zoom: 100, x: 0, y: 0 }, true);
              buzz(12);
              showHud('等比例填充');
              stageGesture.mode0 = 'cover';
              stageGesture.zoom0 = 100;
              stageGesture.dist0 = Math.max(12, dist);
              return;
            }
            if (stageGesture.zoom0 > 100) {
              const nextZoom = clamp(Math.round(stageGesture.zoom0 * ratio), 100, 250);
              applyPrefs(nextZoom === 100 ? { zoom: 100, x: 0, y: 0 } : { zoom: nextZoom }, false);
              showHud(`原始 · ${nextZoom}%`);
            }
            return;
          }

          // 2. 填充模式(100%)下内捏：吸附切回“原始比例”
          if (stageGesture.mode0 === 'cover' && stageGesture.zoom0 <= 102 && ratio <= 0.86) {
            if (!stageGesture.snappedDown) {
              stageGesture.snappedDown = true;
              applyPrefs({ mode: 'contain', zoom: 100, x: 0, y: 0 }, true);
              buzz(12);
              showHud('原始比例');
            }
            return;
          }

          // 3. 连续顺滑缩放（放大状态下缩回 100% 优雅停住，不误跳原始比例）
          if (!stageGesture.snappedDown) {
            const nextZoom = clamp(Math.round(stageGesture.zoom0 * ratio), 100, 250);
            const patch = nextZoom === 100 ? { zoom: 100, x: 0, y: 0 } : { zoom: nextZoom };
            applyPrefs(patch, false);
            const label = MODE_SHORT[layoutState?.fitMode || stageGesture.mode0] || '缩放';
            showHud(`${label} · ${nextZoom}%`);
          }
        } else if (stageGesture.kind === 'pan' && e.touches.length === 1 && prefs.zoom > 100) {
          const t = e.touches[0];
          const dx = t.clientX - stageGesture.startX;
          const dy = t.clientY - stageGesture.startY;
          if (!stageGesture.moved && Math.hypot(dx, dy) < 10) return;
          stageGesture.moved = true;
          if (e.cancelable) e.preventDefault();
          e.stopPropagation();
          const calc = layoutState?.calc;
          if (calc) {
            const isRot = Boolean(cssRotatedRoot);
            const effDx = isRot ? dy : dx;
            const effDy = isRot ? -dx : dy;
            const nx = calc.rangeX > 1 ? stageGesture.x0 + (effDx / calc.rangeX) * 100 : stageGesture.x0;
            const ny = calc.rangeY > 1 ? stageGesture.y0 + (effDy / calc.rangeY) * 100 : stageGesture.y0;
            applyPrefs({ x: nx, y: ny }, false);
          }
        }
      }, { capture: true, passive: false });

      const onTouchFinish = e => {
        if (!stageGesture) return;
        if (e.touches.length === 2) {
          beginPinchGesture(e.touches);
          return;
        }
        stageGesture = null;
      };
      listen(window, 'touchend', '全局双指手势结束', onTouchFinish, { capture: true, passive: true });
      listen(window, 'touchcancel', '全局双指手势取消', onTouchFinish, { capture: true, passive: true });
    }

    function bindTarget(next) {
      if (binding && next && binding.video === next.video && binding.shell === next.shell) {
        return;
      }
      if (expanded && (!next || !containsCrossShadow(expanded.root, next.video))) closeExpanded();
      if (cssRotatedRoot && (!next || !containsCrossShadow(cssRotatedRoot, next.video))) clearCssRotation();
      binding?.events.abort();
      clearNativeFit();
      clearPatch();
      nativeVideoFs = null;
      beforeBaseline = null;
      layoutState = null;
      needWatch = true;
      resetBars();
      binding = null;

      if (!next) {
        hideUITopLayer();
        host.remove();
        watchElements(null);
        return;
      }

      next.video.removeAttribute(ATTR_PREFIX + 'native-fit');
      const ac = new AbortController();
      const opts = { signal: ac.signal };
      binding = { ...next, events: ac };

      const mediaKey = next.video.currentSrc || next.video.src || '';
      if (lastMediaKey && mediaKey && mediaKey !== lastMediaKey) {
        prefs.zoom = 100;
        prefs.x = 0;
        prefs.y = 0;
        syncInputs();
      }
      if (mediaKey) lastMediaKey = mediaKey;

      if (next.video.tagName === 'VIDEO') {
        for (const ev of ['loadedmetadata', 'emptied']) {
          listen(next.video, ev, ev, () => {
            const nextSrc = next.video.currentSrc || next.video.src || '';
            if (lastMediaKey && nextSrc && nextSrc !== lastMediaKey) {
              prefs.zoom = 100;
              prefs.x = 0;
              prefs.y = 0;
              syncInputs();
            }
            if (nextSrc) lastMediaKey = nextSrc;
            resetBars();
            scheduleUpdate(true);
          }, opts);
        }
        for (const ev of ['resize', 'loadeddata', 'seeked', 'playing', 'leavepictureinpicture']) {
          listen(next.video, ev, ev, () => {
            scheduleUpdate(false);
            if (ev !== 'leavepictureinpicture') sampleEmbeddedBars(true);
          }, opts);
        }
        listen(next.video, 'timeupdate', '黑边帧采样', () => sampleEmbeddedBars(false), opts);
        listen(next.video, 'enterpictureinpicture', '进入画中画', () => {
          closeExpanded();
          clearNativeFit();
          clearPatch();
          if (ownedFullscreen) exitOwnFullscreen();
          scheduleUpdate(false);
        }, opts);
        listen(next.video, 'webkitbeginfullscreen', '视频层进入全屏', () => {
          nativeVideoFs = next.video;
          if (shouldAutoLandscapeForMedia(next.video)) lockLandscapeHardware('webkitbeginfullscreen');
          scheduleUpdate(false);
        }, opts);
        listen(next.video, 'webkitendfullscreen', '视频层退出全屏', () => {
          nativeVideoFs = null;
          unlockOrientationHardware();
          scheduleUpdate(false);
        }, opts);
        listen(next.video, 'error', '视频错误', () => {
          recordError('MediaError code=' + (next.video.error?.code || '?'), { name: 'MediaError' });
        }, opts);
      }

    }

    // ==================== 全屏模式判定 ====================
    function detectMode(full, view) {
      if (!binding) return 'inline';
      const { video, player, shell } = binding;
      if (document.pictureInPictureElement === video) return 'pip';

      if (full && full !== video && containsCrossShadow(full, video)) {
        return full === ownedFullscreen || full === pendingFullscreen?.root ? 'player' : 'native';
      }
      if (full === video || (!full && (nativeVideoFs === video || video.webkitDisplayingFullscreen === true))) {
        return 'video';
      }
      if (expanded && containsCrossShadow(expanded.root, video)) {
        return expanded.top ? 'cssTop' : 'css';
      }
      if (cssRotatedRoot && containsCrossShadow(cssRotatedRoot, video)) {
        return 'css';
      }

      if (!full && isIframeFillingScreen(view)) {
        const sr = bounds(shell);
        if (sr && sr.w >= view.w * 0.78 && sr.h >= view.h * 0.75) return 'iframeFull';
      }

      if (!full) {
        const cls = `${player.className || ''} ${shell.className || ''} ${document.body?.className || ''}`;
        const hasPageFsFlag =
          player.classList?.contains('ytp-fullscreen') ||
          shell.hasAttribute?.('fullscreen') ||
          document.body?.hasAttribute?.('faux-fullscreen') ||
          /\b(player-fullscreen|mode-webfullscreen|dplayer-fulled|art-fullscreen-web|vjs-fullscreen|is-fullscreen|web-fullscreen)\b/i.test(cls);
        if (hasPageFsFlag) {
          const area = intersect(bounds(shell), view);
          if (area.w >= view.w * 0.85 && area.h >= view.h * 0.82) return 'page';
        }
      }
      return 'inline';
    }

    // ==================== Top-Layer 永不消失 UI 挂载 ====================
    function mountUI(full, mode, safe, view) {
      // 顶层页面正把 <iframe> 放全屏时，交给 iframe 内部自己的 UI 显示，避免重叠双悬浮球
      if (!binding || isHostDisabled() || (IS_TOP_FRAME && topIframeHoldingFs)) {
        hideUITopLayer();
        host.remove();
        return;
      }

      const isFull = mode !== 'inline' && mode !== 'pip';
      if (!isFull && prefs.fullscreenOnlyUI) {
        hideUITopLayer();
        host.remove();
        return;
      }

      const { player } = binding;
      const useDesktopDock = location.hostname === 'www.youtube.com' && mqFinePointer.matches;
      const dock = useDesktopDock ? player.querySelector?.('.ytp-right-controls') : null;
      const canDock = dock && (!full || containsCrossShadow(full, dock)) && dock.getClientRects().length > 0 &&
        getComputedStyle(dock).visibility !== 'hidden';

      if (canDock) {
        hideUITopLayer();
        if (host.hasAttribute('popover')) host.removeAttribute('popover');
        if (host.parentElement !== dock) dock.appendChild(host);
        host.setAttribute('data-docked', '');
        host.removeAttribute('style');
        setStyle(host, '--panel-w', px(Math.min(304, Math.max(220, view.w - 32))));
        setStyle(host, '--panel-h', px(Math.max(180, view.h - 70)));
        return;
      }

      host.removeAttribute('data-docked');

      // 关键修复：DOM 全屏时将宿主挂进 fullscreenElement 内部，彻底避免 Chromium 将外部节点标记为 inert（点不上去/拖不动），同时用 Top-Layer Popover 置顶！
      const canMountInsideFull = Boolean(
        isFull && full && full !== binding.video && full.tagName !== 'IFRAME' &&
        full.nodeType === 1 && containsCrossShadow(full, binding.video)
      );
      const mountTarget = canMountInsideFull ? full : html;
      const movedHost = host.parentElement !== mountTarget;

      if (movedHost) {
        mountTarget.appendChild(host);
      }

      if (supportsPopover) {
        promoteUIToTopLayer(movedHost);
      }

      if (!drag.active) {
        applyFloatingPosition(safe, view);
      }
    }

    function measureActualVideoRect(media) {
      const r = bounds(media);
      if (!r) return null;
      const cs = getComputedStyle(media);
      const { w: vw, h: vh } = getMediaSize(media);
      if (!vw || !vh || cs.objectFit === 'fill') return { box: r, fit: cs.objectFit };
      const scaleContain = Math.min(r.w / vw, r.h / vh);
      const scale = cs.objectFit === 'cover' ? Math.max(r.w / vw, r.h / vh)
        : cs.objectFit === 'none' ? 1
        : cs.objectFit === 'scale-down' ? Math.min(1, scaleContain)
        : scaleContain;
      const drawW = vw * scale;
      const drawH = vh * scale;
      const painted = box(r.x + (r.w - drawW) / 2, r.y + (r.h - drawH) / 2, drawW, drawH);
      return { box: intersect(painted, r), fit: cs.objectFit };
    }

    // ==================== 主更新循环 ====================
    function update() {
      if (isHostDisabled()) {
        clearNativeFit();
        clearPatch();
        closeExpanded();
        hideUITopLayer();
        host.remove();
        return;
      }

      const nextRoute = getRoute();
      if (nextRoute !== currentRoute) {
        const hadRoute = Boolean(currentRoute);
        currentRoute = nextRoute;
        if (hadRoute) {
          closeExpanded();
          if (ownedFullscreen) exitOwnFullscreen();
          beforeBaseline = null;
          prefs.zoom = 100;
          prefs.x = 0;
          prefs.y = 0;
          syncInputs();
          resetBars();
        }
        needDiscover = true;
      }

      const full = getDeepFullscreenEl();
      if (full !== lastFullscreen) {
        const enteredFs = Boolean(full && !lastFullscreen);
        const exitedFs = Boolean(!full && lastFullscreen);
        if (ownedFullscreen && full !== ownedFullscreen) ownedFullscreen = null;
        lastFullscreen = full;
        needWatch = true;
        needDiscover = true;
        syncViewportMeta();

        if (exitedFs) {
          clearCssRotation();
          unlockOrientationHardware();
        }
        if (enteredFs) {
          promoteUIToTopLayer(true);
        }
        scheduleSettle(enteredFs);
      }

      if (full && expanded) closeExpanded();
      if (expanded?.top && !expanded.root.matches?.(':popover-open')) closeExpanded();

      if (needDiscover) {
        needDiscover = false;
        bindTarget(findActiveBinding());
      }
      if (needWatch) {
        needWatch = false;
        watchElements(full);
      }
      if (!binding) {
        activeMode = 'inline';
        return;
      }

      const view = getViewport();
      updateExpandedBox(view);
      updateCssRotationBox(view);
      const mode = detectMode(full, view);
      const modeChanged = mode !== activeMode;

      // 进入全屏但设备仍处于竖屏 + 视频是横屏片源 -> 主动尝试硬件横屏锁！
      const isNowFull = ['native', 'iframeFull', 'player', 'page', 'cssTop', 'css', 'video'].includes(mode);
      if (modeChanged && isNowFull) {
        if (view.h > view.w && shouldAutoLandscapeForMedia(binding.video)) {
          lockLandscapeHardware('mode-enter-fs');
        }
        promoteUIToTopLayer(true);
      }

      if (modeChanged) {
        clearNativeFit();
        clearPatch();
        beforeBaseline = null;
        if (mode === 'inline' || mode === 'pip') {
          clearCssRotation();
          unlockOrientationHardware();
          $('posDrawer').hidden = true;
          stopPadGesture();
        }
        activeMode = mode;
        bumpToggleVisibility();
      }

      const { video, player, shell } = binding;
      const isRotated = Boolean(cssRotatedRoot && containsCrossShadow(cssRotatedRoot, video));
      const areaRoot = isRotated
        ? cssRotatedRoot
        : (full && full !== video && containsCrossShadow(full, video)
          ? full
          : expanded?.root || (mode === 'iframeFull' ? (document.body || html) : shell));

      const observedArea = bounds(areaRoot) || view;
      const rawArea = isRotated
        ? box(0, 0, view.h, view.w)
        : (mode === 'video' || mode === 'iframeFull' ? view : intersect(observedArea, view));

      const safe = getSafeArea();
      const stage = (!isRotated && prefs.safeBalance) ? balancedSafeStage(rawArea, view, safe) : rawArea;
      const fitMode = resolveFitMode(prefs.mode, stage.w > 1 ? stage : view);

      const isDomFull = ['native', 'iframeFull', 'player', 'page', 'cssTop', 'css'].includes(mode);
      const shouldApply = isDomFull && (prefs.repair || ['player', 'cssTop', 'css'].includes(mode));
      const { w: vidW, h: vidH } = getMediaSize(video);
      const ready = shouldApply && stage.w > 1 && stage.h > 1 && vidW > 0 && vidH > 0;

      const baseKey = [mode, isRotated ? 'r90' : 'r0', Math.round(stage.w), Math.round(stage.h), vidW, vidH].join('|');
      if (!ready) clearPatch();
      if (!beforeBaseline || baseKey !== beforeBaselineKey) {
        if (patchedMedia) clearPatch();
        beforeBaseline = measureActualVideoRect(video);
        beforeBaselineKey = baseKey;
      }

      let appliedPath = null;
      let calc = null;
      let nativeFitApplied = false;
      let diagNotice = '';
      let diagWarn = false;

      if (ready) {
        const res = applyVideoLayout(video, stage, rawArea, areaRoot, fitMode, isRotated);
        appliedPath = res.path;
        calc = res.calc;
      } else if (mode === 'video') {
        const fit = NATIVE_FIT_MAP[fitMode] || 'cover';
        const ok = (full === video || nativeVideoFs === video) && prefs.repair && vidW > 0;
        setNativeFit(ok ? video : null, fit);
        nativeFitApplied = ok && getComputedStyle(video).objectFit === fit;
        diagNotice = nativeFitApplied
          ? '当前为浏览器独立视频层全屏，已应用比例填充；如需拖动缩放，请退出后点“播放器全屏”'
          : '独立视频全屏受限，请退出后点“播放器全屏”或“CSS 全屏”';
        diagWarn = !nativeFitApplied;
      }

      const isLandscape = view.w > view.h;
      const screenLong = Math.max(screen.width, screen.height);
      const screenShort = Math.min(screen.width, screen.height);
      const expectedW = isLandscape ? screenLong : screenShort;
      const systemGapCss = Math.max(0, Math.round((expectedW - view.w) * 10) / 10);
      const systemGapPhys = Math.round(systemGapCss * (window.devicePixelRatio || 1));

      if (isDomFull && !isLandscape && !isRotated && shouldAutoLandscapeForMedia(video)) {
        diagNotice = '检测到当前全屏仍为竖屏：点下方“横屏”可立即强行横屏旋转！';
        diagWarn = true;
      } else if (isDomFull && isLandscape && systemGapCss > 12) {
        diagNotice = `系统在视口外保留约 ${systemGapCss} CSS px (${systemGapPhys} 物理 px) 挖孔黑边。请检查“应用刘海设置→总是显示刘海”，或在“高级”里开启“对称留出安全区”。`;
        diagWarn = true;
      }

      const afterMeasured = measureActualVideoRect(video);
      layoutState = {
        mode,
        fitMode,
        isRotated,
        applied: Boolean(appliedPath),
        appliedPath,
        nativeFitApplied,
        view,
        stage,
        rawArea,
        observedArea,
        safe,
        areaRoot,
        full,
        playerRect: bounds(player),
        shellRect: bounds(shell),
        videoRect: bounds(video),
        afterMeasured,
        beforeBaseline,
        calc,
        systemGapCss,
        systemGapPhys,
        diagNotice,
        diagWarn
      };

      const badge = isNowFull && (appliedPath || nativeFitApplied)
        ? (prefs.zoom > 100 ? `${prefs.zoom}%` : MODE_SHORT[fitMode])
        : '填充';
      if (toggleBtn.textContent !== badge) toggleBtn.textContent = badge;

      const now = performance.now();
      if (isNowFull && (!lastFsSnapshot || modeChanged || now - lastFsSnapTime > 400)) {
        lastFsSnapshot = buildDiagnosticReport();
        lastFsSnapTime = now;
      }

      mountUI(full, mode, safe, view);
      syncPanelUI();
    }

    // ==================== 诊断数据 ====================
    function roundObj(v) {
      if (typeof v === 'number') return Math.round(v * 100) / 100;
      if (!v || typeof v !== 'object') return v;
      if (Array.isArray(v)) return v.map(roundObj);
      return Object.fromEntries(Object.entries(v).map(([k, val]) => [k, roundObj(val)]));
    }

    function buildDiagnosticReport() {
      const L = layoutState;
      const { video, player, shell } = binding || {};
      const dpr = window.devicePixelRatio || 1;
      const view = L?.view || getViewport();
      const beforeMargins = calcMargins(view, L?.beforeBaseline?.box);
      const afterMargins = calcMargins(view, L?.afterMeasured?.box);
      const drift = m => m ? { x: (m.left - m.right) / 2, y: (m.top - m.bottom) / 2 } : null;
      const vcs = video ? getComputedStyle(video) : null;
      const { w: vidW, h: vidH } = getMediaSize(video);

      let verdict = '普通页面，进入全屏后刷新可查看完整诊断。';
      if (L && L.mode !== 'inline' && L.mode !== 'pip') {
        if (L.systemGapCss > 12 && view.w > view.h) {
          verdict = `【系统/浏览器窗口层限制】视口(${Math.round(view.w)}×${Math.round(view.h)})小于屏幕(${Math.max(screen.width, screen.height)}×${Math.min(screen.width, screen.height)})，视口外存在约 ${L.systemGapCss} CSS px (${L.systemGapPhys} 物理 px) 挖孔黑边。`;
        } else if (L.applied) {
          verdict = `【正常生效】已通过 ${L.appliedPath} 渲染全屏 (${Math.round(view.w)}×${Math.round(view.h)})。`;
        } else {
          verdict = `【待处理】当前模式 ${FULL_MODE_LABELS[L.mode]}，可尝试“播放器全屏”或“CSS 全屏”。`;
        }
      }

      return roundObj({
        名称: APP_NAME,
        版本: VERSION,
        时间: new Date().toISOString(),
        页面: location.hostname + location.pathname,
        运行环境: IS_TOP_FRAME ? '顶层页面' : '嵌入式 iframe',
        自动诊断结论: verdict,
        底层钩子与顶层UI: {
          ...hookStats,
          UI已进入TopLayer: uiInTopLayer,
          CSS强制横屏: Boolean(cssRotatedRoot),
          已捕获ShadowRoot数: trackedShadowRoots.size
        },
        viewportMeta: {
          原始值: viewportMetaState.original,
          当前值: viewportMetaState.current,
          已启用cover: viewportMetaState.applied
        },
        屏幕尺寸CSS: { w: screen.width, h: screen.height },
        屏幕物理像素推算: { w: Math.round(screen.width * dpr), h: Math.round(screen.height * dpr) },
        浏览器实际视口: {
          innerW: window.innerWidth,
          innerH: window.innerHeight,
          clientW: html.clientWidth,
          clientH: html.clientHeight
        },
        visualViewport: {
          x: view.x, y: view.y, w: view.w, h: view.h,
          scale: vv?.scale ?? null,
          支持: Boolean(vv)
        },
        系统视口外黑边推算: {
          cssPx: L?.systemGapCss ?? null,
          物理Px推算: L?.systemGapPhys ?? null
        },
        devicePixelRatio: dpr,
        屏幕方向: {
          type: screen.orientation?.type || null,
          angle: screen.orientation?.angle ?? null,
          视口方向: mqLandscape.matches ? '横屏' : '竖屏'
        },
        视频原始分辨率: video ? {
          标签: video.tagName,
          w: vidW,
          h: vidH,
          比例: vidH ? vidW / vidH : null
        } : null,
        视频实际渲染: {
          边界: L?.videoRect ?? null,
          目标几何: L?.calc?.image ?? null,
          实际画面: L?.afterMeasured?.box ?? null,
          computed: vcs ? {
            width: vcs.width,
            height: vcs.height,
            left: vcs.left,
            top: vcs.top,
            objectFit: vcs.objectFit,
            clipPath: vcs.clipPath
          } : null
        },
        播放器容器链: {
          shell: { 元素: describeEl(shell), 边界: L?.shellRect ?? null },
          player: { 元素: describeEl(player), 边界: L?.playerRect ?? null },
          videoParent: { 元素: describeEl(video?.parentElement), 边界: bounds(video?.parentElement) },
          offsetParent: { 元素: describeEl(video?.offsetParent), 边界: bounds(video?.offsetParent) }
        },
        全屏元素: {
          元素: describeEl(L?.full),
          边界: bounds(L?.full)
        },
        黑边估算_视口内CSS像素: {
          修复前: beforeMargins,
          修复后: afterMargins,
          修复前偏移: drift(beforeMargins),
          修复后偏移: drift(afterMargins)
        },
        安全区域env: L?.safe || getSafeArea(),
        当前设置: {
          模式: MODE_LABELS[prefs.mode],
          生效策略: L ? MODE_LABELS[L.fitMode] : null,
          缩放百分比: prefs.zoom,
          位置偏移百分比: { x: prefs.x, y: prefs.y },
          修复模式: L ? FULL_MODE_LABELS[L.mode] : 'inline',
          渲染路径: L?.appliedPath || (L?.nativeFitApplied ? 'native-video-css' : '未激活'),
          悬浮球位置: prefs.pos,
          内嵌黑边状态: barState.status,
          内嵌裁切比例: barState.crop
        },
        JavaScript运行错误: errors.map(e => `${e.entry} ×${e.count}`)
      });
    }

    function refreshDiagnosticText() {
      const nowReport = buildDiagnosticReport();
      if (activeMode !== 'inline' && activeMode !== 'pip') {
        lastFsSnapshot = nowReport;
        lastFsSnapTime = performance.now();
      }
      const payload = lastFsSnapshot && (activeMode === 'inline' || activeMode === 'pip')
        ? { 当前页面: nowReport, 最近一次全屏快照: lastFsSnapshot }
        : nowReport;
      $('report').value = JSON.stringify(payload, null, 2);
    }

    // ==================== 设置读写与面板同步 ====================
    function savePrefs() {
      const toPersist = {
        repair: prefs.repair,
        mode: prefs.mode,
        autoLandscape: prefs.autoLandscape,
        upgradeVideoFs: prefs.upgradeVideoFs,
        cutoutCover: prefs.cutoutCover,
        safeBalance: prefs.safeBalance,
        bars: prefs.bars,
        directPinch: prefs.directPinch,
        fullscreenOnlyUI: prefs.fullscreenOnlyUI,
        disabledHosts: prefs.disabledHosts,
        pos: prefs.pos
      };
      if (!writeStore(STORAGE_KEY, toPersist)) {
        statusMsg = '浏览器限制存储，本次页面内仍生效。';
        statusWarn = true;
      }
    }

    function applyPrefs(patch, persist = true) {
      const next = sanitizePrefs({ ...prefs, ...patch }, true);
      const barsChanged = next.bars !== prefs.bars;
      const cutoutChanged = next.cutoutCover !== prefs.cutoutCover;
      prefs = next;
      if (barsChanged) resetBars();
      if (cutoutChanged) syncViewportMeta();
      syncInputs();
      if (persist) savePrefs();
      scheduleUpdate(false);
    }

    function syncInputs() {
      for (const m of ['auto', 'cover', 'contain', 'stretch']) {
        $('mode-' + m).setAttribute('data-active', prefs.mode === m ? '1' : '0');
      }
      for (const k of ['zoom', 'x', 'y']) {
        $(k).value = String(prefs[k]);
        $(k + 'Out').textContent = `${prefs[k]}%`;
      }
      for (const k of ['repair', 'autoLandscape', 'upgradeVideoFs', 'cutoutCover', 'safeBalance', 'directPinch', 'bars', 'fullscreenOnlyUI']) {
        $(k).checked = Boolean(prefs[k]);
      }
      $('disableSite').checked = isHostDisabled();
    }

    function setView(viewName) {
      $('viewMain').hidden = viewName !== 'main';
      $('viewAdv').hidden = viewName !== 'adv';
      $('viewDiag').hidden = viewName !== 'diag';
      if (viewName === 'diag') refreshDiagnosticText();
      syncPanelUI();
    }

    function syncPanelUI() {
      const open = toggleBtn.getAttribute('aria-expanded') === 'true';
      panelEl.hidden = !open;
      if (!open) return;

      syncPanelAnchor(getViewport(), getSafeArea());

      const isInline = activeMode === 'inline' && !getDeepFullscreenEl() && !cssRotatedRoot;
      $('altFullRow').hidden = !isInline;
      $('exitAltRow').hidden = !(['player', 'cssTop', 'css'].includes(activeMode) || Boolean(cssRotatedRoot));

      const rotBtn = $('toggleRotate');
      rotBtn.textContent = cssRotatedRoot ? '竖屏' : (getViewport().w > getViewport().h ? '翻转' : '横屏');
      rotBtn.setAttribute('data-active', cssRotatedRoot ? '1' : '0');

      const canPos = Boolean(layoutState?.applied);
      $('togglePos').disabled = !canPos;
      if (!canPos) $('posDrawer').hidden = true;
      $('togglePos').setAttribute('data-active', !$('posDrawer').hidden && canPos ? '1' : '0');

      const msg = statusMsg || layoutState?.diagNotice || '';
      const notice = $('notice');
      if (msg) {
        notice.hidden = false;
        if (notice.textContent !== msg) notice.textContent = msg;
        notice.setAttribute('data-warn', (statusMsg ? statusWarn : layoutState?.diagWarn) ? '1' : '0');
      } else {
        notice.hidden = true;
      }
    }

    function setPanelOpen(open) {
      statusMsg = '';
      statusWarn = false;
      toggleBtn.setAttribute('aria-expanded', String(open));
      if (open) {
        toggleBtn.removeAttribute('data-dim');
        clearTimeout(dimTimer);
        promoteUIToTopLayer(false);
        setView('main');
      } else {
        $('posDrawer').hidden = true;
        stopPadGesture();
        bumpToggleVisibility();
      }
      syncPanelUI();
    }

    async function copyDiagnostic() {
      refreshDiagnosticText();
      const ta = $('report');
      try {
        if (!navigator.clipboard?.writeText) throw new Error('NoClipboard');
        await navigator.clipboard.writeText(ta.value);
        statusMsg = '已复制诊断 JSON，可直接粘贴发给我分析。';
        statusWarn = false;
      } catch {
        ta.focus();
        ta.select();
        try {
          const ok = document.execCommand('copy');
          statusMsg = ok ? '已复制诊断 JSON。' : '已全选文本，请手动复制。';
          statusWarn = !ok;
        } catch {
          statusMsg = '已全选文本，请长按手动复制。';
          statusWarn = true;
        }
      }
      syncPanelUI();
    }

    // ==================== 迷你手势板 ====================
    const padEl = $('pad');
    const padPtrs = new Map();
    let padState = null;
    let padLastTap = null;

    function stopPadGesture() {
      for (const id of padPtrs.keys()) {
        if (padEl.hasPointerCapture?.(id)) padEl.releasePointerCapture(id);
      }
      padPtrs.clear();
      padState = null;
      padLastTap = null;
    }

    function rebasePad() {
      const [a, b] = padPtrs.values();
      if (!a) { padState = null; return; }
      padState = {
        dist: b ? Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) : 0,
        start: { ...a },
        zoom: prefs.zoom,
        x: prefs.x,
        y: prefs.y
      };
    }

    listen(padEl, 'pointerdown', '手势板按下', e => {
      if (!layoutState?.applied || padPtrs.size >= 2) return;
      const pt = { x: e.clientX, y: e.clientY };
      padPtrs.set(e.pointerId, { ...pt, start: pt, moved: false, multi: padPtrs.size > 0 });
      if (padPtrs.size === 2) for (const p of padPtrs.values()) p.multi = true;
      padEl.setPointerCapture?.(e.pointerId);
      rebasePad();
    });

    listen(padEl, 'pointermove', '手势板移动', e => {
      const p = padPtrs.get(e.pointerId);
      if (!p || !padState || !layoutState?.applied) return;
      p.x = e.clientX;
      p.y = e.clientY;
      p.moved ||= Math.hypot(p.x - p.start.x, p.y - p.start.y) > 6;
      const [a, b] = padPtrs.values();
      if (b) {
        applyPrefs({ zoom: (padState.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / padState.dist }, false);
      } else if (p.moved && layoutState.calc) {
        const { rangeX, rangeY } = layoutState.calc;
        if (rangeX > 0.5 || rangeY > 0.5) {
          applyPrefs({
            x: rangeX > 0.5 ? padState.x + ((a.x - padState.start.x) / rangeX) * 100 : padState.x,
            y: rangeY > 0.5 ? padState.y + ((a.y - padState.start.y) / rangeY) * 100 : padState.y
          }, false);
        }
      }
    });

    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      listen(padEl, type, '手势板释放', e => {
        const p = padPtrs.get(e.pointerId);
        if (!p) return;
        padPtrs.delete(e.pointerId);
        const now = performance.now();
        if (type === 'pointerup' && !p.moved && !p.multi) {
          if (padLastTap && now - padLastTap.time <= 340 && Math.hypot(p.x - padLastTap.x, p.y - padLastTap.y) < 28) {
            applyPrefs({ mode: DEFAULTS.mode, zoom: 100, x: 0, y: 0 }, true);
            showHud('已恢复默认比例');
            padLastTap = null;
          } else {
            padLastTap = { x: p.x, y: p.y, time: now };
          }
        } else {
          padLastTap = null;
        }
        rebasePad();
      });
    }

    // ==================== 控件事件与防穿透 ====================
    for (const ev of ['click', 'dblclick', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'keydown', 'keyup']) {
      host.addEventListener(ev, e => {
        if (ev === 'keydown' && e.key === 'Escape') {
          if (!panelEl.hidden) setPanelOpen(false);
          else if (expanded || cssRotatedRoot) closeExpanded();
        }
        e.stopPropagation();
      });
    }

    listen(window, 'pointerdown', '点击外部收起面板', e => {
      if (panelEl.hidden) return;
      const path = e.composedPath ? e.composedPath() : [];
      if (path.includes(host) || e.target === host || host.contains(e.target)) return;
      setPanelOpen(false);
    }, { capture: true, passive: true });

    listen(toggleBtn, 'click', '切换面板(桌面/键盘兜底)', () => {
      if (performance.now() < drag.suppressClickUntil) return;
      setPanelOpen(panelEl.hidden);
    });
    listen($('closePanel'), 'click', '关闭面板', () => setPanelOpen(false));
    listen($('playerFull'), 'click', '启动播放器全屏', launchPlayerFullscreen);
    listen($('cssFull'), 'click', '启动 CSS 全屏', () => openCssFullscreen('手动启用'));
    listen($('exitAlt'), 'click', '退出脚本全屏', () => {
      if (expanded || cssRotatedRoot) closeExpanded();
      else exitOwnFullscreen();
      setPanelOpen(false);
    });
    listen($('toggleRotate'), 'click', '切换横屏旋转', () => { handleRotateButtonClick(); });
    listen($('togglePos'), 'click', '展开位置微调', () => {
      $('posDrawer').hidden = !$('posDrawer').hidden;
      if ($('posDrawer').hidden) stopPadGesture();
      syncPanelUI();
    });
    listen($('openAdv'), 'click', '打开高级设置', () => setView('adv'));
    listen($('backFromAdv'), 'click', '返回主界面', () => setView('main'));
    listen($('openDiag'), 'click', '打开诊断', () => setView('diag'));
    listen($('backFromDiag'), 'click', '退出诊断', () => setView('main'));
    listen($('refreshDiag'), 'click', '刷新诊断', refreshDiagnosticText);
    listen($('copyDiag'), 'click', '复制诊断', () => { copyDiagnostic(); });

    listen($('resetAll'), 'click', '恢复默认设置', () => {
      clearCssRotation();
      applyPrefs({ mode: DEFAULTS.mode, zoom: 100, x: 0, y: 0 }, true);
      stopPadGesture();
      showHud('已恢复默认比例');
    });
    listen($('resetPos'), 'click', '重置悬浮球位置', () => {
      applyPrefs({ pos: DEFAULT_POS }, true);
      showHud('悬浮球已归位');
    });

    for (const m of ['auto', 'cover', 'contain', 'stretch']) {
      listen($('mode-' + m), 'click', '切换比例模式', () => {
        applyPrefs({ mode: m, zoom: 100, x: 0, y: 0 }, true);
        showHud(`模式：${MODE_SHORT[m]}`);
      });
    }

    for (const [k, defVal] of [['zoom', 100], ['x', 0], ['y', 0]]) {
      const input = $(k);
      listen(input, 'input', '拖动滑块', () => applyPrefs({ [k]: input.valueAsNumber }, false));
      listen($(k + 'Out'), 'click', '重置单项数值', () => {
        applyPrefs({ [k]: defVal }, false);
        showHud(`${k === 'zoom' ? '缩放' : k === 'x' ? '水平' : '垂直'}已归位`);
      });
    }

    for (const k of ['repair', 'autoLandscape', 'upgradeVideoFs', 'cutoutCover', 'safeBalance', 'directPinch', 'bars', 'fullscreenOnlyUI']) {
      const cb = $(k);
      listen(cb, 'change', '切换高级选项', () => applyPrefs({ [k]: cb.checked }, true));
    }

    listen($('disableSite'), 'change', '切换当前网站停用', () => {
      const disable = $('disableSite').checked;
      const list = prefs.disabledHosts.filter(h => h !== CURRENT_HOST);
      if (disable) list.push(CURRENT_HOST);
      applyPrefs({ disabledHosts: list }, true);
      if (disable) {
        setPanelOpen(false);
        showHud(`已在 ${CURRENT_HOST} 停用`, 1400);
      }
    });

    // ==================== 全网 SPA、全屏、旋转与导航监听 ====================
    for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) {
      listen(document, ev, '全屏状态变更', () => {
        syncViewportMeta();
        const f = getDeepFullscreenEl();
        if (f) promoteUIToTopLayer(true);
        scheduleUpdate(true);
        scheduleSettle(Boolean(f));
      });
    }
    for (const ev of ['yt-navigate-finish', 'yt-page-data-updated', 'state-navigateend']) {
      listen(document, ev, 'SPA 路由跳转', () => scheduleUpdate(true));
    }
    if (window.navigation && typeof window.navigation.addEventListener === 'function') {
      listen(window.navigation, 'navigatesuccess', 'Navigation API 跳转', () => scheduleUpdate(true));
    }
    listen(window, 'popstate', '历史记录跳转', () => scheduleUpdate(true));
    listen(window, 'hashchange', 'Hash 变化', () => scheduleUpdate(true));

    // 使用 composedPath()[0] 穿透 Shadow DOM 事件重定目标
    listen(document, 'play', '捕获视频播放', e => {
      const realTarget = e.composedPath?.()[0] || e.target;
      if (realTarget !== binding?.video && realTarget?.tagName === 'VIDEO') {
        scheduleUpdate(true);
      }
    }, true);
    listen(document, 'loadedmetadata', '捕获视频元数据', e => {
      const realTarget = e.composedPath?.()[0] || e.target;
      if (realTarget?.tagName === 'VIDEO') scheduleUpdate(true);
    }, true);

    listen(window, 'resize', '窗口尺寸变更', () => scheduleUpdate(!binding), { passive: true });
    listen(window, 'orientationchange', '设备旋转', () => { scheduleUpdate(false); scheduleSettle(false); });
    listen(screen.orientation, 'change', '屏幕方向变更', () => { scheduleUpdate(false); scheduleSettle(false); });
    listen(mqLandscape, 'change', '横竖屏切换', () => { scheduleUpdate(false); scheduleSettle(false); });
    if (vv) {
      listen(vv, 'resize', 'visualViewport 缩放', () => scheduleUpdate(false), { passive: true });
      listen(vv, 'scroll', 'visualViewport 滚动', () => scheduleUpdate(false), { passive: true });
    }
    listen(document, 'visibilitychange', '页面可见性变化', () => {
      if (!document.hidden) scheduleUpdate(true);
    });
    listen(document, 'keydown', 'ESC 退出全屏', e => {
      if (e.key === 'Escape' && (expanded || cssRotatedRoot)) {
        e.preventDefault();
        closeExpanded();
      }
    });

    function startDiscovery() {
      domDiscovery.observe(html, { childList: true, subtree: true });
      needWatch = true;
      scheduleUpdate(true);
    }

    listen(window, 'pagehide', '页面挂起清理', () => {
      suspended = true;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      clearSettleTimers();
      clearTimeout(dimTimer);
      clearTimeout(hudTimer);
      cancelDragTimer();
      domDiscovery.disconnect();
      watchForVisibleMedia([]);
      bindTarget(null);
      closeExpanded();
      if (ownedFullscreen) exitOwnFullscreen();
      unlockOrientationHardware();
      stopPadGesture();
    });
    listen(window, 'pageshow', '页面恢复', () => {
      if (!suspended) return;
      suspended = false;
      syncViewportMeta();
      startDiscovery();
    });

    installGlobalDirectGestures();
    syncInputs();
    resetBars();
    startDiscovery();
  }

  // ==================== 智能懒激活哨兵（覆盖异步注入 + Closed Shadow DOM + 休眠省电） ====================
  let sentinelObserver = null;

  function probeForVideos() {
    if (engineActivated || isHostDisabled()) return;
    if (getDeepFullscreenEl() || hostReportedFullscreen || collectMediaElements(document, 3).length > 0) {
      sentinelObserver?.disconnect();
      sentinelObserver = null;
      ensureEngineActivated();
    }
  }

  if (!isHostDisabled()) {
    for (const ev of ['play', 'playing', 'loadedmetadata', 'canplay']) {
      document.addEventListener(ev, guard('媒体事件唤醒', e => {
        if (engineActivated) return;
        const real = e.composedPath?.()[0] || e.target;
        if (real?.tagName === 'VIDEO' || e.target?.tagName === 'VIDEO') {
          sentinelObserver?.disconnect();
          sentinelObserver = null;
          ensureEngineActivated();
        }
      }), { capture: true, passive: true });
    }
    for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) {
      document.addEventListener(ev, guard('全屏事件唤醒', () => {
        if (!engineActivated) probeForVideos();
      }), { passive: true });
    }
    if (window.navigation && typeof window.navigation.addEventListener === 'function') {
      window.navigation.addEventListener('navigatesuccess', guard('导航唤醒', () => {
        if (!engineActivated) setTimeout(probeForVideos, 350);
      }));
    }

    // 轻量级新增节点哨兵：捕获异步 React/Vue 渲染出来但尚未播放的 <video>/<bwp-video>
    sentinelObserver = new MutationObserver(guard('异步视频哨兵', records => {
      if (engineActivated) {
        sentinelObserver?.disconnect();
        sentinelObserver = null;
        return;
      }
      for (const r of records) {
        for (const n of r.addedNodes) {
          if (n.nodeType === 1 && (n.tagName === 'VIDEO' || n.tagName === 'BWP-VIDEO' || n.querySelector?.('video, bwp-video'))) {
            sentinelObserver?.disconnect();
            sentinelObserver = null;
            ensureEngineActivated();
            return;
          }
        }
      }
    }));

    const startSentinel = () => {
      if (engineActivated) return;
      probeForVideos();
      if (!engineActivated && sentinelObserver) {
        sentinelObserver.observe(html, { childList: true, subtree: true });
      }
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', guard('DOM 就绪探测', startSentinel), { once: true });
    } else {
      startSentinel();
    }
    window.addEventListener('load', guard('Load 兜底探测', probeForVideos), { once: true });
  }
})();
