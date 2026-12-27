import { signOut } from '../../data/panel';
import type { Row } from '../../ui/form';
import { SYNC } from './options';
import { SET } from './types';
import type { Category } from './types';
import { NB } from '../../ui/lang';

const NO_LIMIT = ['不限', 'No limit'] as const;
const LDAP: Row[] = [
  ['ldapHost', 'text', ['主机', 'Host'], SET, null, ['ldap.example.com', 'ldap.example.com']],
  ['ldapPort', 'num', ['端口', 'Port']],
  ['ldapUseTLS', 'sw', ['使用 TLS', 'Use TLS']],
  [
    'ldapInsecureSkipVerify',
    'sw',
    ['跳过证书验证', 'Skip certificate verification'],
    SET,
    ['存在中间人攻击风险', 'Vulnerable to man-in-the-middle attacks'],
    null,
    'ldapUseTLS',
  ],
  [
    'ldapBindDN',
    'text',
    ['Bind DN', 'Bind DN'],
    SET,
    null,
    ['cn=admin,dc=example,dc=com', 'cn=admin,dc=example,dc=com'],
  ],
  ['ldapPassword', 'secret', ['Bind 密码', 'Bind password']],
  [
    'ldapBaseDN',
    'text',
    ['Base DN', 'Base DN'],
    SET,
    null,
    ['dc=example,dc=com', 'dc=example,dc=com'],
  ],
  ['ldapUserFilter', 'text', ['用户过滤器', 'User filter']],
  ['ldapUserAttr', 'text', ['用户名属性', 'Username attribute'], SET, null, ['mail', 'mail']],
];
const FLAGS: Row[] = [
  [
    'ldapVlessField',
    'text',
    ['启用状态属性', 'Enabled attribute'],
    SET,
    null,
    ['vless_enabled', 'vless_enabled'],
  ],
  [
    'ldapFlagField',
    'text',
    ['自定义状态属性', 'Custom flag attribute'],
    SET,
    ['设置后将覆盖上一项', 'Overrides the attribute above when set'],
  ],
  ['ldapTruthyValues', 'text', ['表示启用的值', 'Values that mean enabled']],
  [
    'ldapInvertFlag',
    'sw',
    ['反转判断', 'Invert'],
    SET,
    ['当属性表示“已禁用”时开启', 'Turn on if the attribute means “disabled”'],
  ],
];

export const ACCOUNT: Category = {
  id: 'account',
  name: ['账号', 'Account'],
  groups: ({ sheet, doors }) => [
    {
      rows: [
        [
          'password',
          'go',
          ['用户名和密码', 'Username and password'],
          SET,
          null,
          '/settings/account/password',
        ],
        [
          'twoFactorEnable',
          'go',
          ['双重验证', 'Two-step verification'],
          sheet.get('twoFactorEnable') ? ['已开启', 'On'] : ['未开启', 'Off'],
          [
            `登录时需输入验证器中的 6${NB}位验证码`,
            'Requires a 6-digit code from your authenticator app at sign-in',
          ],
          '/settings/account/twostep',
        ],
        ['signout', 'go', ['退出登录', 'Sign out'], '', null, () => void signOut()],
      ],
    },
    {
      name: ['LDAP', 'LDAP'],
      rows: [
        [
          'ldapEnable',
          'sw',
          ['LDAP 同步', 'LDAP sync'],
          SET,
          sheet.get('ldapEnable')
            ? null
            : ['开启后可配置服务器和过滤条件', 'Turn on to configure the server and filters'],
        ],
      ],
    },
    { when: 'ldapEnable', rows: LDAP },
    { name: ['用户匹配', 'User matching'], when: 'ldapEnable', rows: FLAGS },
    {
      name: ['同步', 'Sync'],
      when: 'ldapEnable',
      rows: [
        ['ldapSyncCron', 'pick', ['同步频率', 'Frequency'], SET, null, SYNC],
        [
          'ldapInboundTags',
          'many',
          ['新用户的入站', 'Inbounds for new users'],
          SET,
          null,
          doors,
          null,
          ['未选择', 'None selected'],
        ],
        [
          'ldapAutoCreate',
          'sw',
          ['自动添加用户', 'Add users automatically'],
          SET,
          ['将 LDAP 中新增的用户添加到以上入站', 'Adds new LDAP users to the inbounds above'],
        ],
        [
          'ldapAutoDelete',
          'sw',
          ['自动删除用户', 'Delete users automatically'],
          SET,
          [
            '从以上入站中删除 LDAP 中已不存在的用户',
            'Removes users that are no longer in LDAP from those inbounds',
          ],
        ],
        [
          'ldapDefaultTotalGB',
          'num.gb',
          ['新用户流量上限', 'Data limit for new users'],
          '',
          null,
          NO_LIMIT,
        ],
        [
          'ldapDefaultExpiryDays',
          'num.day',
          ['新用户有效期', 'Validity for new users'],
          '',
          null,
          ['永久', 'No expiry'],
        ],
        [
          'ldapDefaultLimitIP',
          'num.each',
          ['新用户 IP 数量上限', 'IP limit for new users'],
          '',
          null,
          NO_LIMIT,
        ],
      ],
    },
  ],
};
