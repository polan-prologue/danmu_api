// 自动匹配同名剧集：跨源合并时优先年份更新的条目，同时保留年份缺失条目。

import test from 'node:test';
import assert from 'node:assert/strict';
import { matchAnime } from '../../apis/dandan-api.js';
import { Globals } from '../../configs/globals.js';
import TencentSource from '../../sources/tencent.js';
import BilibiliSource from '../../sources/bilibili.js';
import { createFavoriteAnime, resetFavoriteState } from '../helpers/favorites.js';

function candidate(title, id, source) {
  const anime = createFavoriteAnime(title, 3, id);
  anime.source = source;
  anime.links.forEach(link => { link.title = `【${source === 'bilibili' ? 'bilibili1' : 'qq'}】第${link.id % 10}集`; });
  return anime;
}

test('自动匹配同名剧集优先年份更新的跨源条目', async t => {
  resetFavoriteState({
    LOG_LEVEL: 'error', ANIME_TITLE_SIMPLIFIED: 'false', TITLE_TO_CHINESE: 'false',
    USE_BANGUMI_DATA: 'false', TMDB_API_KEY: '', TITLE_MAPPING_TABLE: '', TITLE_PLATFORM_MAP: '',
    AUTO_MATCH_MAPPING_TABLE: '', PLATFORM_ORDER: '',
  });
  Globals.envs.sourceOrderArr = ['tencent', 'bilibili'];

  const older = candidate('哈利·波特与魔法石(2001)【TV】from tencent', 941001, 'tencent');
  const newer = candidate('哈利·波特与魔法石(2026)【TV】from bilibili', 941002, 'bilibili');
  const noYear = candidate('哈利·波特与魔法石【TV】from bilibili', 941003, 'bilibili');

  let records = [older, newer];
  t.mock.method(TencentSource.prototype, 'search', async () => [{}]);
  t.mock.method(BilibiliSource.prototype, 'search', async () => [{}]);
  t.mock.method(TencentSource.prototype, 'handleAnimes', async (_source, _title, results, details) => {
    const anime = records.find(item => item.source === 'tencent');
    if (!anime) return;
    results.push(anime);
    details.set(String(anime.animeId), anime);
  });
  t.mock.method(BilibiliSource.prototype, 'handleAnimes', async (_source, _title, results, details) => {
    for (const anime of records.filter(item => item.source === 'bilibili')) {
      results.push(anime);
      details.set(String(anime.animeId), anime);
    }
  });

  const run = async () => {
    const request = new Request('http://localhost/api/v2/match', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fileName: '哈利·波特与魔法石 S01E01' }),
    });
    return (await matchAnime(new URL(request.url), request, 'year-preference')).json();
  };

  const matched = await run();
  assert.equal(matched.matches[0]?.animeId, newer.animeId, '同名时应优先 2026 版本');

  records = [noYear];
  Globals.searchCache = new Map();
  const missingYear = await run();
  assert.equal(missingYear.matches[0]?.animeId, noYear.animeId, '年份缺失的条目仍应参与匹配');
});
