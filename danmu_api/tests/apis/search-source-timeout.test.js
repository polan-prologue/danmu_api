// 搜索逐源软截止：单个源站挂起时不再拖住整体搜索结果。
// 用假定时器模拟 15s 截止，避免测试真的等待。

import dotenv from 'dotenv';
dotenv.config();

import test from 'node:test';
import assert from 'node:assert';
import { searchAnime } from '../../apis/dandan-api.js';
import { Globals } from '../../configs/globals.js';
import TencentSource from '../../sources/tencent.js';
import BilibiliSource from '../../sources/bilibili.js';
import YoukuSource from '../../sources/youku.js';
import { resetSearchState } from '../helpers/context.js';

test('搜索时单个源站挂起会被软截止隔离', async t => {
  resetSearchState();
  Globals.init({ SOURCE_ORDER: 'tencent,bilibili', VOD_REQUEST_TIMEOUT: '10000', LOG_LEVEL: 'error' });

  const originals = {
    tencentSearch: TencentSource.prototype.search,
    tencentHandle: TencentSource.prototype.handleAnimes,
    bilibiliSearch: BilibiliSource.prototype.search,
    bilibiliHandle: BilibiliSource.prototype.handleAnimes,
  };
  t.after(() => {
    TencentSource.prototype.search = originals.tencentSearch;
    TencentSource.prototype.handleAnimes = originals.tencentHandle;
    BilibiliSource.prototype.search = originals.bilibiliSearch;
    BilibiliSource.prototype.handleAnimes = originals.bilibiliHandle;
    resetSearchState();
  });

  TencentSource.prototype.search = () => new Promise(() => {});
  TencentSource.prototype.handleAnimes = async () => {};
  BilibiliSource.prototype.search = async () => ({ animes: [] });
  BilibiliSource.prototype.handleAnimes = async () => {};

  t.mock.timers.enable({ apis: ['setTimeout'] });
  const pending = searchAnime(new URL('http://localhost/api/v2/search/anime?keyword=source-timeout'));
  await new Promise(resolve => setImmediate(resolve));
  t.mock.timers.tick(60000);

  const body = await (await pending).json();
  assert.equal(body.errorCode, 0);
  assert.deepEqual(body.animes, []);
});

test('搜索源并发上限：超过 SEARCH_SOURCE_CONCURRENCY 的源排队执行', async t => {
  resetSearchState();
  Globals.init({ SOURCE_ORDER: 'tencent,bilibili,youku', SEARCH_SOURCE_CONCURRENCY: '2', LOG_LEVEL: 'error' });

  const originals = {
    tencentSearch: TencentSource.prototype.search,
    bilibiliSearch: BilibiliSource.prototype.search,
    youkuSearch: YoukuSource.prototype.search,
    tencentHandle: TencentSource.prototype.handleAnimes,
    bilibiliHandle: BilibiliSource.prototype.handleAnimes,
    youkuHandle: YoukuSource.prototype.handleAnimes,
  };
  t.after(() => {
    TencentSource.prototype.search = originals.tencentSearch;
    BilibiliSource.prototype.search = originals.bilibiliSearch;
    YoukuSource.prototype.search = originals.youkuSearch;
    TencentSource.prototype.handleAnimes = originals.tencentHandle;
    BilibiliSource.prototype.handleAnimes = originals.bilibiliHandle;
    YoukuSource.prototype.handleAnimes = originals.youkuHandle;
    resetSearchState();
  });

  let active = 0;
  let maxActive = 0;
  const started = [];
  const searchStub = label => async () => {
    started.push(label);
    active++;
    maxActive = Math.max(maxActive, active);
    await new Promise(resolve => setTimeout(resolve, 10));
    active--;
    return { animes: [] };
  };
  TencentSource.prototype.search = searchStub('tencent');
  BilibiliSource.prototype.search = searchStub('bilibili');
  YoukuSource.prototype.search = searchStub('youku');
  TencentSource.prototype.handleAnimes = async () => {};
  BilibiliSource.prototype.handleAnimes = async () => {};
  YoukuSource.prototype.handleAnimes = async () => {};

  const body = await (await searchAnime(new URL('http://localhost/api/v2/search/anime?keyword=source-concurrency'))).json();
  assert.equal(body.errorCode, 0);
  assert.equal(maxActive, 2, `同时执行的源应不超过 2，实际 ${maxActive}`);
  assert.deepEqual(started.sort(), ['bilibili', 'tencent', 'youku']);
});
