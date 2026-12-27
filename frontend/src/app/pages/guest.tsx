import { useState } from 'react';
import type { ReactNode } from 'react';

import type { Device, Guest as Mine, Way } from '../data/guest';
import { Chips } from '../ui/choose';
import { CodeRow } from '../ui/code-row';
import { copy, copyLink } from '../ui/copy';
import { ago, amount, day, daysUntil } from '../ui/format';
import { count, join, L, list, NB, same2, sentence, useLang } from '../ui/lang';
import { Act, Acts, breakable, Btn, Fact, Facts, Lede, Note, Say, Tab } from '../ui/parts';
import { Qr } from '../ui/qr';
import { Solo } from './solo';

const DAY = 86_400_000;

const isOn = ({ state }: Mine) => state === 'active' || state === 'unlimited';

function headline({ state, total, used }: Mine) {
  if (state === 'disabled') return L('已停用', 'Disabled');
  if (state === 'expired') return L('已到期', 'Expired');
  if (state === 'depleted') return L('流量已用尽', 'Data used up');
  if (!total) return L('不限流量', 'Unlimited data');
  const left = amount(total - used);
  return L(`剩余 ${left}`, `${left} left`);
}
/** What the plan is: how much there is in all, and until when. */
function plan(mine: Mine) {
  const { total, until, state } = mine;
  const all = total ? L(`共 ${amount(total)}`, `${amount(total)} total`) : '';
  const over = state === 'expired';
  const first = Math.round(-until / DAY);
  const end =
    until > 0
      ? L(`${day(until)}到期`, `${over ? 'expired on' : 'expires on'} ${day(until)}`)
      : until < 0
        ? L(
            `有效期 ${first}${NB}天，首次连接起算`,
            `valid for ${count(first, 'day')} from the first connection`,
          )
        : isOn(mine)
          ? L('永久有效', 'never expires')
          : '';
  return sentence(
    join(all, end) || L('请联系管理员恢复使用', 'contact the admin to restore access'),
  );
}

const DEVICES = (): readonly [Device, string][] => [
  ['ios', 'iPhone'],
  ['android', 'Android'],
  ['pc', L('电脑', 'Desktop')],
];
const storeOf = (href: string) =>
  href.includes('apple.com') ? 'App Store' : href.includes('google.com') ? 'Google Play' : 'GitHub';

/** From nothing to connected, for the device in hand. */
function Start({ mine, first }: { mine: Mine; first: Device }) {
  const [on, setOn] = useState(first);
  const [pick, setPick] = useState('');
  const link = <Act onPress={() => void copyLink(mine.link)}>{L('复制链接', 'Copy link')}</Act>;
  const tabs = (
    <div className="tabs">
      {DEVICES().map(([id, name]) => (
        <Tab key={id} label={name} on={on === id} onPress={() => setOn(id)} />
      ))}
    </div>
  );
  if (on === 'pc') {
    return (
      <>
        {tabs}
        <section>
          <h2>{L('在客户端中添加订阅链接', 'Add the subscription link to your client')}</h2>
          <Btn main onPress={() => void copyLink(mine.link)}>
            {L('复制链接', 'Copy link')}
          </Btn>
        </section>
        <section>
          <h2>{L('手机扫码导入', 'Scan to add it on your phone')}</h2>
          <Qr value={mine.link} />
        </section>
      </>
    );
  }
  const apps = mine.apps[on];
  const app = apps.find((a) => a.name === pick) ?? apps[0];
  return (
    <>
      {tabs}
      <section>
        <h2>{L('安装客户端', 'Install a client')}</h2>
        <Chips
          label="App"
          now={app.name}
          options={apps.map(({ name }) => [name, same2(name)])}
          pick={setPick}
        />
        {app.store && (
          <Acts>
            <Act href={app.store}>
              {L(
                `前往 ${storeOf(app.store)} 下载 ${app.name}`,
                `Get ${app.name} from ${storeOf(app.store)}`,
              )}
            </Act>
          </Acts>
        )}
      </section>
      <section>
        <h2>
          {isOn(mine)
            ? L('导入订阅', 'Import the subscription')
            : L('导入订阅（恢复后可用）', 'Import the subscription (works once restored)')}
        </h2>
        <Btn main href={app.url}>
          {L(`导入到 ${app.name}`, `Import to ${app.name}`)}
        </Btn>
        <Acts>{link}</Acts>
      </section>
    </>
  );
}

function WayRows({ way }: { way: Way }) {
  return (
    <>
      <CodeRow id={way.id} name={breakable(way.name)} note={way.note} value={way.link} />
      {way.conf && (
        <CodeRow
          id={`${way.id}-conf`}
          name={L(`${way.name} 配置文件`, `${way.name} configuration file`)}
          value={way.conf}
          file={`${way.name}.conf`}
        />
      )}
    </>
  );
}

/** Opened in a browser the address shows this page again; this one is the file itself. */
const raw = (url: string) => `${url}${url.includes('?') ? '&' : '?'}view=raw`;
function Format({ id, name, url }: { id: string; name: ReactNode; url: string }) {
  return (
    <CodeRow id={id} name={name} value={url}>
      <Act href={raw(url)}>{L('下载', 'Download')}</Act>
    </CodeRow>
  );
}

export function Guest({ mine, device }: { mine: Mine; device: Device }) {
  useLang();
  const { title, names, state, news, ways } = mine;
  const left = mine.until < 0 ? Math.round(-mine.until / DAY) : Math.max(0, daysUntil(mine.until));
  const every = `${mine.every}${NB}`;
  return (
    <Solo
      tab={title || L('我的订阅', 'My subscription')}
      acts={mine.support && <Act href={mine.support}>{L('联系管理员', 'Contact admin')}</Act>}
    >
      <Note>{[title, list(names)].filter(Boolean).join(' · ')}</Note>
      <h1 tabIndex={-1} className={isOn(mine) ? undefined : 'bad'}>
        {headline(mine)}
      </h1>
      <Lede>{plan(mine)}</Lede>
      {news && <Say>{news}</Say>}
      <div className="steps">
        {mine.usual && <Start mine={mine} first={device} />}
        <section>
          <h2>{L('用量', 'Usage')}</h2>
          <Facts>
            <Fact name={L('下载', 'Download')}>{amount(mine.down)}</Fact>
            <Fact name={L('上传', 'Upload')}>{amount(mine.up)}</Fact>
            <Fact name={L('最近在线', 'Last online')}>
              {mine.online
                ? L('在线', 'Online')
                : mine.seen
                  ? ago(mine.seen)
                  : mine.up || mine.down
                    ? L('无记录', 'No record')
                    : L('从未连接', 'Never')}
            </Fact>
            <Fact name={L('剩余天数', 'Days left')}>
              {!mine.until
                ? L('不限', 'No limit')
                : left || state === 'expired'
                  ? String(left)
                  : L(`不到 1${NB}天`, 'Less than a day')}
            </Fact>
          </Facts>
        </section>
        {ways.length > 0 && (
          <section>
            <h2>{L('线路', 'Configurations')}</h2>
            {ways.map((way) => (
              <WayRows key={way.id} way={way} />
            ))}
            {ways.length > 1 && (
              <Acts>
                <Act
                  onPress={() =>
                    void copy(
                      ways.map((way) => way.link).join('\n'),
                      L(`已复制 ${ways.length}${NB}条链接`, `Copied ${ways.length} links`),
                    )
                  }
                >
                  {L('复制全部', 'Copy all')}
                </Act>
              </Acts>
            )}
          </section>
        )}
        {(mine.json || mine.clash) && (
          <section>
            <h2>{L('其他格式', 'Other formats')}</h2>
            {mine.json && <Format id="json" name="JSON" url={mine.json} />}
            {mine.clash && <Format id="clash" name="Clash / Mihomo" url={mine.clash} />}
          </section>
        )}
      </div>
      {mine.usual && (
        <Note>
          {mine.every > 0 &&
            L(
              `客户端每 ${every}小时自动更新订阅。`,
              `Clients refresh every ${count(mine.every, 'hour')}. `,
            )}
          {L('请勿将链接分享给他人。', 'Don’t share this link.')}
        </Note>
      )}
    </Solo>
  );
}
