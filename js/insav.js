/**
 * xptv_insav.js — InsAV（insav.tv）XPTV 源
 * 编写: 2026-12-16
 *
 * 说明：
 *   insav.yxjs 为映匣加密格式（YXS1.js.k1.*），无法离线解出源码；
 *   本脚本直接按 insav.tv 前端协议重写为 XPTV 原生源。
 *
 * 协议要点（均已实测）：
 *   接口   POST https://insav.tv/api/{path}
 *          请求头 Content-Type: application/json、suffix: NWSdef、lang: zh
 *          请求体 {"post-data": AES-256-CBC(JSON)}，内部字段按 key 排序拼 sign_key 做 MD5 填 encode_sign
 *          响应   {"data": AES-256-CBC 密文, "suffix": 6位后缀}，IV = IV_BASE + suffix
 *   分区   site=1 有码 / site=2 无码 / site=3 动漫 / site=4 4K
 *   列表   video/lists（type: 1 推荐 / 3 免费 / 4 中字；keyword 搜索）
 *          video/hotLists（order: 1 总榜 / 2 本月 / 3 本周 / 4 今日）
 *   配置   config/lists 返回免鉴权 CDN：
 *          no_au_thumb_url（当前 https://mmjs.1vkx.cn）直接返回明文 JPEG 封面（无需 DES 解密 .txt）
 *          no_au_video_url（当前 https://tvinsberk.bhstz.com）直接返回标准 AES-128 HLS（含 VIP 影片）
 *   取流   新/中期目录（/ms/syms/、/ms/sym/、/ms/swms/、/ms/swm/、/hanime1/ms/、/4k/ms/）
 *          直接拼 {no_au_video_url}{目录}/hls/1/index.m3u8，无需登录和签名，1080P 完整可播。
 *          免费片（private=0）另提供官方签名线路（video/getVideoUrl）。
 *          2022–2023 年极少数 /upload/admin/ 旧目录 VIP 片无直连路径，需在自定义配置中填入账号 token。
 *
 * 自定义配置（可选，JSON）：
 *   {"site":"https://insav.tv","token":"可选VIP账号ins_tokenxyz"}
 */

const CryptoJS = createCryptoJS()

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

const AES_KEY = '0XxdjmI55ZjjqQLO3nI7gGqrBP0Vz9jS'
const AES_IV_BASE = 'RWf23muavY'
const SIGN_KEY = 'NRkw0g3iJLDvw5tJ5PuVt5276z0SOuyL'
const REQ_SUFFIX = 'NWSdef'

const DEFAULT_SITE = 'https://insav.tv'
const DEFAULT_THUMB_HOST = 'https://mmjs.1vkx.cn'
const DEFAULT_VIDEO_HOST = 'https://tvinsberk.bhstz.com'

const PAGE_SIZE = 20
const SITE_LABELS = { 1: '有码', 2: '无码', 3: '动漫', 4: '4K' }

const S = {
    site: DEFAULT_SITE,
    token: '',
    thumbHost: DEFAULT_THUMB_HOST,
    videoHost: DEFAULT_VIDEO_HOST,
    cfgLoaded: false,
}

function tab(name, ext) {
    return { name: name, ui: 1, ext: ext }
}

let appConfig = {
    ver: 20261216,
    title: 'InsAV',
    site: DEFAULT_SITE,
    tabs: [
        tab('最新有码', { site: 1, ep: 'video/lists' }),
        tab('有码中字', { site: 1, ep: 'video/lists', type: 4 }),
        tab('有码推荐', { site: 1, ep: 'video/lists', type: 1 }),
        tab('有码月热', { site: 1, ep: 'video/hotLists', order: 2 }),
        tab('有码周热', { site: 1, ep: 'video/hotLists', order: 3 }),
        tab('有码日热', { site: 1, ep: 'video/hotLists', order: 4 }),
        tab('有码免费', { site: 1, ep: 'video/lists', type: 3 }),
        tab('最新无码', { site: 2, ep: 'video/lists' }),
        tab('无码推荐', { site: 2, ep: 'video/lists', type: 1 }),
        tab('无码月热', { site: 2, ep: 'video/hotLists', order: 2 }),
        tab('无码免费', { site: 2, ep: 'video/lists', type: 3 }),
        tab('最新动漫', { site: 3, ep: 'video/lists' }),
        tab('动漫推荐', { site: 3, ep: 'video/lists', type: 1 }),
        tab('动漫月热', { site: 3, ep: 'video/hotLists', order: 2 }),
        tab('最新4K', { site: 4, ep: 'video/lists' }),
        tab('4K推荐', { site: 4, ep: 'video/lists', type: 1 }),
        tab('4K月热', { site: 4, ep: 'video/hotLists', order: 2 }),
    ],
}

async function getConfig(ext) {
    if (ext) {
        try {
            const cfg = argsify(ext)
            if (cfg && cfg.site) {
                S.site = String(cfg.site).replace(/\/+$/, '')
                appConfig.site = S.site
            }
            if (cfg && cfg.token) S.token = String(cfg.token).trim()
            if (cfg && cfg.thumbHost) S.thumbHost = String(cfg.thumbHost).replace(/\/+$/, '')
            if (cfg && cfg.videoHost) S.videoHost = String(cfg.videoHost).replace(/\/+$/, '')
        } catch (e) {}
    }
    return jsonify(appConfig)
}

/* ------------------------------------------------------------------ */
/* 加解密 / 签名 / 请求                                                 */
/* ------------------------------------------------------------------ */

function aesEncrypt(plain, suffix) {
    const key = CryptoJS.enc.Utf8.parse(AES_KEY)
    const iv = CryptoJS.enc.Utf8.parse(AES_IV_BASE + (suffix || REQ_SUFFIX))
    return CryptoJS.AES.encrypt(CryptoJS.enc.Utf8.parse(plain), key, {
        iv: iv,
        mode: CryptoJS.mode.CBC,
        padding: CryptoJS.pad.Pkcs7,
    }).toString()
}

function aesDecrypt(b64, suffix) {
    const key = CryptoJS.enc.Utf8.parse(AES_KEY)
    const iv = CryptoJS.enc.Utf8.parse(AES_IV_BASE + (suffix || REQ_SUFFIX))
    return CryptoJS.AES.decrypt(b64, key, {
        iv: iv,
        mode: CryptoJS.mode.CBC,
        padding: CryptoJS.pad.Pkcs7,
    }).toString(CryptoJS.enc.Utf8)
}

function signPayload(obj) {
    const keys = Object.keys(obj).sort()
    let str = ''
    for (let i = 0; i < keys.length; i++) {
        str += keys[i] + '=' + obj[keys[i]] + '&'
    }
    return CryptoJS.MD5(str + SIGN_KEY).toString()
}

function parseJson(raw) {
    if (raw && typeof raw === 'object') return raw
    if (typeof raw !== 'string' || !raw.trim()) return null
    try { return JSON.parse(raw) } catch (e) { return null }
}

function toast(msg) {
    $print('InsAV ' + String(msg))
    try {
        if (typeof $utils !== 'undefined' && $utils && typeof $utils.toastError === 'function') {
            $utils.toastError(String(msg))
        }
    } catch (e) {}
}

async function apiPost(path, params) {
    const payload = {
        site: 1,
        device: 1,
        timestamp: Date.now(),
    }
    if (params && typeof params === 'object') {
        Object.keys(params).forEach(function (k) {
            const v = params[k]
            if (v !== undefined && v !== null && v !== '') payload[k] = v
        })
    }
    payload.encode_sign = signPayload(payload)
    const body = JSON.stringify({ 'post-data': aesEncrypt(JSON.stringify(payload), REQ_SUFFIX) })

    const resp = await $fetch.post(S.site + '/api/' + path, body, {
        headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json, text/plain, */*',
            'suffix': REQ_SUFFIX,
            'lang': 'zh',
            'User-Agent': UA,
            'Origin': S.site,
            'Referer': S.site + '/',
        },
        timeout: 15000,
    })

    const wrap = parseJson(resp && resp.data)
    if (!wrap || !wrap.data) return null
    if (typeof wrap.data === 'object') return wrap.data

    const plain = aesDecrypt(String(wrap.data), String(wrap.suffix || REQ_SUFFIX))
    return parseJson(plain)
}

let cfgPromise = null

async function ensureConfig() {
    if (S.cfgLoaded) return
    if (!cfgPromise) {
        cfgPromise = (async function () {
            try {
                const res = await apiPost('config/lists', { site: 1 })
                const d = res && res.code === 1 && res.data
                if (d && typeof d === 'object') {
                    if (d.no_au_thumb_url && /^https?:\/\//i.test(d.no_au_thumb_url)) {
                        S.thumbHost = String(d.no_au_thumb_url).replace(/\/+$/, '')
                    }
                    if (d.no_au_video_url && /^https?:\/\//i.test(d.no_au_video_url)) {
                        S.videoHost = String(d.no_au_video_url).replace(/\/+$/, '')
                    }
                    S.cfgLoaded = true
                }
            } catch (e) {
                $print('InsAV config/lists 获取失败，使用默认 CDN: ' + e)
            } finally {
                cfgPromise = null
            }
        })()
    }
    await cfgPromise
}

/* ------------------------------------------------------------------ */
/* 路径 / 卡片工具                                                      */
/* ------------------------------------------------------------------ */

function clean(t) {
    return String(t == null ? '' : t).replace(/\s+/g, ' ').trim()
}

function normPath(u) {
    if (!u) return ''
    let s = String(u).trim()
    if (/^https?:\/\//i.test(s)) {
        const m = s.match(/^https?:\/\/[^\/]+(\/[^?#]*)/i)
        s = m ? m[1] : ''
    }
    if (!s) return ''
    return s.charAt(0) === '/' ? s : '/' + s
}

function coverUrl(v) {
    const p = normPath(v && (v.preview || v.thumb))
    if (!p) return ''
    return S.thumbHost + p
}

// 从封面路径推导免鉴权 HLS 地址；支持 /ms/syms/、/ms/sym/、/ms/swms/、/ms/swm/、/hanime1/ms/、/4k/ms/
function deriveDirectHls(thumb, preview) {
    const cands = [normPath(thumb), normPath(preview)]
    for (let i = 0; i < cands.length; i++) {
        const p = cands[i]
        if (!p || p.indexOf('/ms/') < 0) continue
        const dir = p.replace(/\/[^\/]+$/, '')
        if (!dir || dir === p) continue
        const primary = S.videoHost + dir + '/hls/1/index.m3u8'
        const alt = dir.indexOf('/hanime1/') === 0
            ? S.videoHost + dir.replace(/^\/hanime1/, '') + '/hls/1/index.m3u8'
            : ''
        return { url: primary, altUrl: alt }
    }
    return null
}

function formatDuration(sec) {
    const n = parseInt(sec, 10)
    if (!n || n <= 0) return ''
    const h = Math.floor(n / 3600)
    const m = Math.floor((n % 3600) / 60)
    const s = n % 60
    const pad = function (x) { return x < 10 ? '0' + x : '' + x }
    return h > 0 ? h + ':' + pad(m) + ':' + pad(s) : pad(m) + ':' + pad(s)
}

function toCard(v, site, showZone) {
    const id = String(v.id)
    const remarks = []
    if (showZone && SITE_LABELS[site]) remarks.push(SITE_LABELS[site])
    if (Number(v.subtitle) === 1) remarks.push('中字')
    if (Number(v.private) === 0) remarks.push('免费')
    const dur = formatDuration(v.duration)
    if (dur) remarks.push(dur)
    const actor = v.actor && v.actor.name ? clean(v.actor.name) : ''
    if (actor && actor !== '佚名' && actor !== 'Hanime1') remarks.push(actor)
    if (!remarks.length && v.play) remarks.push(String(v.play) + '播放')

    return {
        vod_id: site + '_' + id,
        vod_name: clean(v.title) || ('InsAV #' + id),
        vod_pic: coverUrl(v),
        vod_remarks: remarks.join(' · '),
        ext: {
            id: id,
            site: site,
            thumb: v.thumb || '',
            preview: v.preview || '',
            priv: v.private,
        },
    }
}

/* ------------------------------------------------------------------ */
/* 列表 / 搜索                                                         */
/* ------------------------------------------------------------------ */

async function getCards(ext) {
    ext = argsify(ext)
    const page = Math.max(1, parseInt(ext.page, 10) || 1)
    const site = parseInt(ext.site, 10) || 1
    const ep = String(ext.ep || 'video/lists')

    await ensureConfig()

    const params = { site: site, page: page, limit: PAGE_SIZE }
    if (ep === 'video/hotLists') {
        params.order = ext.order || 2
    } else if (ext.type) {
        params.type = ext.type
    }

    let rows = []
    try {
        const res = await apiPost(ep, params)
        const box = res && res.code === 1 && res.data
        if (box && Array.isArray(box.data)) {
            const lastPage = parseInt(box.last_page, 10)
            if (!lastPage || page <= lastPage) rows = box.data
        }
    } catch (e) {
        $print('InsAV getCards 失败: ' + e)
    }

    $print('InsAV site=' + site + ' ' + ep + ' 第' + page + '页 → ' + rows.length + ' 条')
    return jsonify({
        list: rows.map(function (v) { return toCard(v, site, false) }),
        page: page,
    })
}

async function search(ext) {
    ext = argsify(ext)
    const keyword = clean(ext.text || ext.wd || '')
    const page = Math.max(1, parseInt(ext.page, 10) || 1)

    if (!keyword) return jsonify({ list: [], page: page })

    await ensureConfig()

    const sites = [1, 2, 3, 4]
    const limits = { 1: 12, 2: 8, 3: 6, 4: 4 }
    const results = await Promise.all(sites.map(async function (site) {
        try {
            const res = await apiPost('video/lists', {
                site: site,
                page: page,
                limit: limits[site],
                keyword: keyword,
            })
            const box = res && res.code === 1 && res.data
            if (!box || !Array.isArray(box.data)) return []
            const lastPage = parseInt(box.last_page, 10)
            if (lastPage && page > lastPage) return []
            return box.data.map(function (v) { return toCard(v, site, true) })
        } catch (e) {
            $print('InsAV search site=' + site + ' 失败: ' + e)
            return []
        }
    }))

    const list = []
    const seen = {}
    results.forEach(function (arr) {
        arr.forEach(function (card) {
            if (!card || seen[card.vod_id]) return
            seen[card.vod_id] = true
            list.push(card)
        })
    })

    $print('InsAV 搜索「' + keyword + '」第' + page + '页 → ' + list.length + ' 条')
    return jsonify({ list: list, page: page })
}

/* ------------------------------------------------------------------ */
/* 详情 / 播放                                                         */
/* ------------------------------------------------------------------ */

function parseVidExt(ext) {
    let id = String(ext.id || '')
    let site = parseInt(ext.site, 10) || 0
    if (!id && ext.vod_id) {
        const s = String(ext.vod_id)
        const m = s.match(/^(\d+)_(\d+)$/)
        if (m) {
            site = site || parseInt(m[1], 10)
            id = m[2]
        } else {
            id = s
        }
    }
    return { id: id, site: site || 1 }
}

async function fetchOfficialUrl(site, vid) {
    const params = { site: site, vid: vid }
    if (S.token) params.token = S.token
    const res = await apiPost('video/getVideoUrl', params)
    if (res && res.code === 1 && typeof res.data === 'string' && /^https?:\/\//i.test(res.data)) {
        return { ok: true, url: res.data }
    }
    return {
        ok: false,
        code: res ? res.code : 0,
        msg: res && res.msg ? String(res.msg) : '接口未返回播放地址',
    }
}

async function getTracks(ext) {
    ext = argsify(ext)
    const info = parseVidExt(ext)
    const id = info.id
    const site = info.site
    if (!id) return jsonify({ list: [] })

    await ensureConfig()

    let thumb = ext.thumb || ''
    let preview = ext.preview || ''
    let priv = ext.priv
    let label = '正片'

    try {
        const res = await apiPost('video/info', { site: site, vid: id })
        const d = res && res.code === 1 && res.data
        if (d && typeof d === 'object') {
            if (d.thumb) thumb = d.thumb
            if (d.preview) preview = d.preview
            if (d.private !== undefined) priv = d.private
            if (d.mash && d.mash !== '暂无番号') label = clean(d.mash)
        }
    } catch (e) {
        $print('InsAV video/info 失败: ' + e)
    }

    const groups = []
    const direct = deriveDirectHls(thumb, preview)

    if (direct) {
        groups.push({
            title: '直连线路',
            tracks: [{
                name: label,
                pan: '',
                ext: {
                    id: id,
                    site: site,
                    url: direct.url,
                    altUrl: direct.altUrl,
                    priv: priv,
                },
            }],
        })
    }

    // 免费片或已配置账号 token 时提供官方签名线路；老目录无直连路径时也兜底尝试官方接口
    if (Number(priv) === 0 || S.token || !direct) {
        if (!direct && Number(priv) !== 0 && !S.token) {
            const probe = await fetchOfficialUrl(site, id)
            if (probe.ok) {
                groups.push({
                    title: '官方线路',
                    tracks: [{
                        name: label,
                        pan: '',
                        ext: { id: id, site: site, mode: 'api', url: probe.url },
                    }],
                })
            } else {
                toast('该老片为VIP专属且无直连路径（' + probe.msg + '），暂无法免登录播放')
            }
        } else {
            groups.push({
                title: '官方线路',
                tracks: [{
                    name: label,
                    pan: '',
                    ext: {
                        id: id,
                        site: site,
                        mode: 'api',
                        fallbackUrl: direct ? direct.url : '',
                    },
                }],
            })
        }
    }

    $print('InsAV ' + site + '_' + id + ' → ' + (groups.length ? groups.map(function (g) { return g.title }).join(' / ') : '无可用线路'))
    return jsonify({ list: groups })
}

async function isValidM3u8(url) {
    try {
        const resp = await $fetch.get(url, {
            headers: { 'User-Agent': UA },
            timeout: 10000,
        })
        const text = typeof (resp && resp.data) === 'string' ? resp.data : ''
        return text.indexOf('#EXTM3U') >= 0
    } catch (e) {
        return false
    }
}

async function getPlayinfo(ext) {
    ext = argsify(ext)
    await ensureConfig()

    let url = ''

    if (ext.mode === 'api') {
        try {
            const r = await fetchOfficialUrl(parseInt(ext.site, 10) || 1, String(ext.id || ''))
            if (r.ok) {
                url = r.url
            } else if (ext.fallbackUrl) {
                $print('InsAV 官方线路失败(' + r.msg + ')，改用直连线路')
                url = String(ext.fallbackUrl)
            } else {
                toast('官方线路获取失败：' + r.msg)
            }
        } catch (e) {
            if (ext.fallbackUrl) url = String(ext.fallbackUrl)
            else toast('官方线路异常：' + e)
        }
    } else {
        url = String(ext.url || '')
        if (!url && ext.id) {
            const info = parseVidExt(ext)
            try {
                const res = await apiPost('video/info', { site: info.site, vid: info.id })
                const d = res && res.code === 1 && res.data
                const direct = d ? deriveDirectHls(d.thumb, d.preview) : null
                if (direct) {
                    url = direct.url
                    ext.altUrl = direct.altUrl
                }
            } catch (e) {}
        }
        // hanime1 路径偶发需要去掉 /hanime1 前缀，仅此时做一次校验
        if (url && ext.altUrl && !(await isValidM3u8(url))) {
            $print('InsAV 主路径不可用，尝试备用路径')
            url = String(ext.altUrl)
        }
    }

    $print('InsAV 播放地址: ' + url.slice(0, 120))
    return jsonify({
        urls: url ? [url] : [],
        headers: [{ 'User-Agent': UA }],
    })
}
