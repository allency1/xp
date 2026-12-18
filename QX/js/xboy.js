/*
 * xboy v3 调试版：在 v3 基础上加日志 + 通用播放字段兜底
 * 用途：定位"点播放跳购买页"到底卡在哪个接口
 *
 * 与 v3 的差别：
 *  1. 每个匹配到的 /api/ 请求都打印 [xboy] URL 和响应摘要到 QX 日志
 *  2. 额外做一层播放字段兜底：canWatch / hadWatch / canLoad / downloadPermission /
 *     isFree / isSubscription / hadSubscription / allow* 等统一解锁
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

  // 播放/观看/下载/订阅相关的通用兜底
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
      if (v !== null && typeof v === 'object') {
        unlockPlayFields(v, depth + 1);
        continue;
      }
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
    obj.hadWatch = true;
    obj.canWatch = true;
  } else if (u.indexOf('/versioniosnew') !== -1) {
    obj.Force = '-1';
  } else if (u.indexOf('/movie/') !== -1) {
    markIsFreeDeep(obj, 0);
  }

  // 通用播放字段兜底（所有接口都跑一遍）
  unlockPlayFields(obj, 0);

  var after = JSON.stringify(obj);
  console.log('[xboy] URL: ' + url);
  console.log('[xboy] BEFORE: ' + before.slice(0, 1200));
  console.log('[xboy] AFTER : ' + after.slice(0, 1200));

  $done({ body: after });
})();
