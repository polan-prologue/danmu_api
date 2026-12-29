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
