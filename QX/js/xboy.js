/*
 * xboy v4 调试版：解决点播放不跳购买页但播放界面不出来的问题
 *
 * 日志显示：api/movie/watch 返回
 *   {"data":{"hadWatch":false,"canWatch":false,"checkId":"00000000-0000-0000-0000-000000000000"},"playList":null}
 * 脚本已把 data.hadWatch/data.canWatch 改成 true，但 App 仍每 3 秒轮询 watch，
 * 说明它还要看 data.checkId（全 0 视为无效）和/或 playList（null 拿不到播放源）。
 *
 * 本版改动：
 *  1. watch 响应：checkId 换成固定非零 UUID，playList 填入试探结构（url 用日志里的示例视频）
 *  2. 日志里额外打印请求 method / body，方便看 App 到底传了什么
 *  3. 其余改写与 v3_debug 相同
 */
(function () {
  var url = ($request && $request.url) || '';
  var body = ($response && $response.body) || '';
  var u = url.toLowerCase();

  if (u.indexOf('xo2xo.live') === -1 && u.indexOf('xboy.app') === -1) {
    $done({ body: body });
    return;
  }

  var obj;
  try {
    obj = JSON.parse(body);
  } catch (e) {
    $done({ body: body });
    return;
  }

  var before = JSON.stringify(obj);
  var FAR = '2999-09-09 23:59:59';
  var FAKE_CHECK_ID = '11111111-1111-1111-1111-111111111111';
  var DEMO_URL = 'https://a.xo2xo.live/ImageAll/SpecialVideo/97b6473464cc46888d86.mp4';

  function markIsFreeDeep(node, depth) {
    if (!node || typeof node !== 'object' || depth > 12) return;
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) markIsFreeDeep(node[i], depth + 1);
      return;
    }
    var keys = Object.keys(node);
    for (var j = 0; j < keys.length; j++) {
      var k = keys[j], v = node[k];
      if (k.toLowerCase() === 'isfree') node[k] = true;
      else if (v !== null && typeof v === 'object') markIsFreeDeep(v, depth + 1);
    }
  }

  function unlockBoolsDeep(node, depth) {
    if (!node || typeof node !== 'object' || depth > 10) return;
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) unlockBoolsDeep(node[i], depth + 1);
      return;
    }
    var keys = Object.keys(node);
    for (var j = 0; j < keys.length; j++) {
      var k = keys[j], v = node[k];
      if (v === false) node[k] = true;
      else if (v !== null && typeof v === 'object') unlockBoolsDeep(v, depth + 1);
    }
  }

  var TRUE_FIELDS = [
    'canwatch', 'hadwatch', 'canplay', 'hadplay', 'canload', 'hadload', 'candownload',
    'haddownloaditem', 'haddownload', 'downloadpermission', 'allowwatch', 'allowplay',
    'allowdownload', 'canview', 'hadview', 'isvip', 'isvipuser', 'vipstatus',
    'issubscription', 'hadsubscription', 'issubscribed', 'hassubscription',
    'canwatchmovie', 'canplaymovie', 'isplay', 'isplaying'
  ];
  var FALSE_FIELDS = [
    'needpay', 'needvip', 'needbuy', 'needpurchase', 'needunlock', 'needlogin',
    'needauth', 'islock', 'locked', 'islocked', 'ispaywall'
  ];
  function unlockPlayFields(node, depth) {
    if (!node || typeof node !== 'object' || depth > 12) return;
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) unlockPlayFields(node[i], depth + 1);
      return;
    }
    var keys = Object.keys(node);
    for (var j = 0; j < keys.length; j++) {
      var k = keys[j], v = node[k];
      var lk = k.toLowerCase();
      if (v !== null && typeof v === 'object') { unlockPlayFields(v, depth + 1); continue; }
      if (typeof v === 'boolean' || v === 0 || v === 1 || v === '0' || v === '1' || v === 'true' || v === 'false') {
        if (TRUE_FIELDS.indexOf(lk) !== -1) node[k] = (typeof v === 'string') ? 'true' : (typeof v === 'number' ? 1 : true);
        else if (FALSE_FIELDS.indexOf(lk) !== -1) node[k] = (typeof v === 'string') ? 'false' : (typeof v === 'number' ? 0 : false);
      }
    }
  }

  if (u.indexOf('/account/indexdetail') !== -1) {
    obj.vipLevel = 3;
    obj.vipEndTime = FAR;
    obj.cartoonVip = true;
    obj.cartoonVipEndTime = FAR;
  } else if (u.indexOf('/account/isvip') !== -1 || u.indexOf('/account/checkvip') !== -1) {
    unlockBoolsDeep(obj, 0);
  } else if (u.indexOf('/download/useranddownloadinfo') !== -1) {
    obj.isVip = true;
    obj.vipLevel = 3;
    obj.vipEndTime = FAR;
    obj.downloadPermission = true;
    obj.allCount = 99999;
    obj.toDayCanLoadCount = 99999;
    obj.showAdv = false;
  } else if (u.indexOf('/movie/detailinfo') !== -1) {
    if (obj.movie && typeof obj.movie === 'object') {
      obj.movie.isFree = true;
      obj.movie.hadDownLoadItem = true;
      obj.movie.isW4BVip = false;
    }
    obj.canWatch = true;
  } else if (u.indexOf('/movie/specialsvipdata') !== -1) {
    var list = obj.data || obj.result || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && typeof list[i] === 'object') {
        list[i].hadSubscription = true;
        list[i].isSubscription = true;
        list[i].endTime = FAR;
      }
    }
  } else if (u.indexOf('/movie/watch') !== -1) {
    if (obj.data && typeof obj.data === 'object') {
      obj.data.hadWatch = true;
      obj.data.canWatch = true;
      if (!obj.data.checkId || /^0+$/.test(String(obj.data.checkId).replace(/-/g, ''))) {
        obj.data.checkId = FAKE_CHECK_ID;
      }
    }
    obj.hadWatch = true;
    obj.canWatch = true;
    if (!obj.playList) {
      obj.playList = [{
        id: '1', name: '线路1', title: '线路1', line: 1, lineName: '线路1',
        type: 0, sourcetype: 0,
        url: DEMO_URL, playUrl: DEMO_URL, sourceUrl: DEMO_URL
      }];
    }
  } else if (u.indexOf('/versioniosnew') !== -1) {
    obj.Force = '-1';
  } else if (u.indexOf('/movie/') !== -1) {
    markIsFreeDeep(obj, 0);
  }

  unlockPlayFields(obj, 0);

  var after = JSON.stringify(obj);
  console.log('[xboy] URL: ' + url + ' [' + (($request && $request.method) || '?') + ']');
  if ($request && $request.body) console.log('[xboy] REQ : ' + String($request.body).slice(0, 800));
  console.log('[xboy] BEFORE: ' + before.slice(0, 1200));
  console.log('[xboy] AFTER : ' + after.slice(0, 1200));

  $done({ body: after });
})();
