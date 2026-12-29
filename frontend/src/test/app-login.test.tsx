import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { Login } from '@/app/pages/login';
import { PromiseUtil } from '@/utils';

let twostep = false;
let tried: Record<string, string>[] = [];
/** Whether the panel lets this one in. */
let takes: (form: Record<string, string>) => boolean = () => false;
const server = setupServer(
  http.get('*/csrf-token', () => HttpResponse.json({ success: true, obj: 't' })),
  http.post('*/getTwoFactorEnable', () => HttpResponse.json({ success: true, obj: twostep })),
  http.post('*/login', async ({ request }) => {
    const form = Object.fromEntries(new URLSearchParams(await request.text()));
    tried.push(form);
    return HttpResponse.json({ success: takes(form) });
  }),
);
/** Done as soon as the browser was told to load the page: this one still shows for a moment. */
const inside = vi.fn(() => Promise.resolve());
beforeAll(() => server.listen());
afterAll(() => server.close());
beforeEach(() => {
  twostep = false;
  tried = [];
  takes = () => false;
  inside.mockClear();
});
afterEach(() => server.resetHandlers());

const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
const digits = () => screen.getByLabelText<HTMLInputElement>(/6 位验证码/);
/** The way a browser fills them in: the page is not told. */
const fill = (name: string, password: string) => {
  field('用户名').value = name;
  field('密码').value = password;
};
const write = (where: HTMLInputElement, value: string) =>
  fireEvent.input(where, { target: { value } });
const press = (key: string, more?: KeyboardEventInit) =>
  fireEvent.keyDown(document.activeElement!, { key, ...more });
const button = () => screen.getByRole('button', { name: '登录' });
const said = () => screen.findByRole('alert').then((el) => el.textContent);
/** The line in hand. */
const line = () => document.activeElement?.getAttribute('name');

describe('one line at a time', () => {
  it('is over with Return, unless there is nothing in it', () => {
    render(<Login onIn={inside} />);
    press('Enter');
    expect(line()).toBe('username');
    write(field('用户名'), 'admin');
    press('Enter');
    expect(line()).toBe('password');
    press('Enter');
    expect(line()).toBe('password');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(tried).toEqual([]);
  });

  it('is not over when Return only picks a word from an input method', () => {
    render(<Login onIn={inside} />);
    write(field('用户名'), 'guan li');
    press('Enter', { isComposing: true });
    expect(line()).toBe('username');
  });

  it('goes back up once the lower one is empty, but not under a key held down', () => {
    render(<Login onIn={inside} />);
    write(field('用户名'), 'admin');
    press('Enter');
    write(field('密码'), 'x');
    press('Backspace');
    expect(line()).toBe('password');
    write(field('密码'), '');
    press('Backspace', { repeat: true });
    expect(line()).toBe('password');
    press('Backspace');
    expect(line()).toBe('username');
    expect(field('用户名').selectionStart).toBe('admin'.length);
  });

  it('keeps the caret when somebody clicks beside the text', () => {
    render(<Login onIn={inside} />);
    write(field('用户名'), 'admin');
    press('Enter');
    expect(fireEvent.mouseDown(screen.getByRole('main'))).toBe(false);
    field('密码').blur();
    fireEvent.mouseDown(screen.getByRole('main'));
    expect(line()).toBe('password');
  });

  it('is the missing one when the button is pressed too early', () => {
    render(<Login onIn={inside} />);
    fill('', 'right');
    act(() => field('密码').focus());
    fireEvent.click(button());
    expect(line()).toBe('username');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(tried).toEqual([]);
  });
});

describe('a browser that fills them in', () => {
  const touched = (yes: boolean) =>
    Object.defineProperty(navigator, 'userActivation', {
      configurable: true,
      value: { hasBeenActive: yes },
    });
  afterEach(() => Reflect.deleteProperty(navigator, 'userActivation'));
  /** jsdom has no animations, so React listens for the name older browsers had for this. */
  const filled = () =>
    fireEvent(field('密码'), new Event('webkitAnimationStart', { bubbles: true }));

  it('before anybody came: a single Return signs in', async () => {
    touched(false);
    render(<Login onIn={inside} />);
    fill('admin', 'right');
    filled();
    press('Enter');
    await waitFor(() => expect(tried).toHaveLength(1));
  });

  it('only to show what a choice would be: nothing moves', () => {
    touched(true);
    render(<Login onIn={inside} />);
    filled();
    expect(line()).toBe('username');
  });

  it('from its list, while the name is in hand: goes on to the password', () => {
    render(<Login onIn={inside} />);
    write(field('用户名'), 'admin');
    write(field('密码'), 'right');
    expect(line()).toBe('password');
  });
});

describe('a password filler', () => {
  /** It takes the focus along, presses a key of its own and writes. */
  const put = (where: HTMLInputElement, value: string) => {
    act(() => where.focus());
    press('x');
    write(where, value);
  };
  const inHand = () => document.querySelector('[data-at="0"] > input')?.getAttribute('name');
  const pause = (ms: number) => act(() => PromiseUtil.sleep(ms));

  it('goes back to where it began: a single Return still signs in', async () => {
    render(<Login onIn={inside} />);
    put(field('用户名'), 'admin');
    put(field('密码'), 'right');
    act(() => field('用户名').focus());
    await waitFor(() => expect([line(), inHand()]).toEqual(['password', 'password']));
    press('Enter');
    await waitFor(() => expect(tried).toHaveLength(1));
  });

  it('leaves nothing with the focus: Return signs in all the same', async () => {
    render(<Login onIn={inside} />);
    put(field('用户名'), 'admin');
    put(field('密码'), 'right');
    act(() => field('密码').blur());
    fireEvent.keyDown(document.body, { key: 'Enter' });
    await waitFor(() => expect(tried).toHaveLength(1));
  });

  it('works from a window of its own, and the page hears of the focus afterwards', async () => {
    render(<Login onIn={inside} />);
    put(field('用户名'), 'admin');
    put(field('密码'), 'right');
    act(() => field('密码').blur());
    await pause(150);
    act(() => field('用户名').focus());
    await waitFor(() => expect([line(), inHand()]).toEqual(['password', 'password']));
  });

  it('goes through both lines again without moving them up and down', async () => {
    render(<Login onIn={inside} />);
    write(field('用户名'), 'admin');
    press('Enter');
    act(() => field('用户名').focus());
    expect(inHand()).toBe('password');
    put(field('密码'), 'right');
    await pause(150);
    expect([line(), inHand()]).toEqual(['password', 'password']);
  });

  it('is not at work when somebody moves on without a key or a click', async () => {
    render(<Login onIn={inside} />);
    put(field('用户名'), 'admin');
    put(field('密码'), 'right');
    await pause(150);
    // The arrows above the keyboard of a phone, or a screen reader.
    act(() => field('用户名').focus());
    await pause(150);
    expect([line(), inHand()]).toEqual(['username', 'username']);
  });

  it('is not at work when somebody deletes the password and goes on to the name', async () => {
    render(<Login onIn={inside} />);
    write(field('用户名'), 'admin');
    press('Enter');
    write(field('密码'), 'r');
    write(field('密码'), '');
    press('Backspace');
    await pause(150);
    expect([line(), inHand()]).toEqual(['username', 'username']);
  });

  it('shows a menu of its own, and that is not a click beside the text', () => {
    render(<Login onIn={inside} />);
    const menu = document.body.appendChild(document.createElement('div'));
    expect(fireEvent.mouseDown(menu)).toBe(true);
    menu.remove();
  });
});

it('sends what the browser filled in, and lets in once', async () => {
  takes = () => true;
  render(<Login onIn={inside} />);
  fill('admin', 'right');
  fireEvent.click(button());
  await waitFor(() => expect(inside).toHaveBeenCalledTimes(1));
  expect(tried).toEqual([{ username: 'admin', password: 'right', twoFactorCode: '' }]);
  await act(() => PromiseUtil.sleep(0));
  expect(screen.getByRole('button', { name: '登录中…' })).toHaveProperty('disabled', true);
  // The panel is on its way; pressing Return again must not sign in a second time.
  fireEvent.submit(document.querySelector('form')!);
  await act(() => PromiseUtil.sleep(20));
  expect([tried.length, inside.mock.calls.length]).toEqual([1, 1]);
});

it('says how long it takes once the server has stopped listening', async () => {
  render(<Login onIn={inside} />);
  const wrong = async (nth: number) => {
    fill('admin', `wrong${nth}`);
    fireEvent.click(button());
    await waitFor(() => expect(tried).toHaveLength(nth));
    await screen.findByRole('button', { name: '登录' });
    return said();
  };
  for (const nth of [1, 2, 3, 4]) expect(await wrong(nth)).toBe('用户名或密码错误');
  expect([line(), field('密码').value]).toEqual(['password', '']);
  expect(await wrong(5)).toBe('连续 5\u00a0次登录失败，请在 15\u00a0分钟后重试');
  // A panel that is away is another matter, however often the password was wrong before.
  server.use(http.post('*/login', () => HttpResponse.error()));
  fill('admin', 'right');
  fireEvent.click(button());
  await waitFor(async () => expect(await said()).toBe('面板无响应，请确认面板正在运行'));
  expect(field('密码').value).toBe('right');
});

describe('the digits of an authenticator', () => {
  const upToDigits = async (password: string) => {
    twostep = true;
    render(<Login onIn={inside} />);
    write(field('用户名'), 'admin');
    press('Enter');
    write(field('密码'), password);
    press('Enter');
    await waitFor(() => expect(line()).toBe('code'));
  };

  it('are one more line, sent once there are six and written anew when they are wrong', async () => {
    takes = ({ twoFactorCode }) => twoFactorCode === '222222';
    await upToDigits('right');
    write(digits(), '11111');
    press('Enter');
    expect(tried).toEqual([]);
    // Pasted the way an app shows it, with a space in the middle.
    write(digits(), '111 111');
    expect(await said()).toBe('验证失败，验证码已过期或密码错误');
    expect([line(), digits().value]).toEqual(['code', '']);
    write(digits(), '222222');
    await waitFor(() => expect(inside).toHaveBeenCalledTimes(1));
    expect(tried.map((form) => [form.password, form.twoFactorCode])).toEqual([
      ['right', '111111'],
      ['right', '222222'],
    ]);
  });

  // A line that has the caret but takes no keys loses them, and a phone puts its keyboard away.
  it('can be written from the moment the caret is there', async () => {
    const writable: boolean[] = [];
    const look = ({ target }: Event) => writable.push(!(target as HTMLInputElement).readOnly);
    document.addEventListener('focusin', look);
    await upToDigits('right');
    document.removeEventListener('focusin', look);
    expect(writable).toEqual([true, true, true]);
  });

  it('are sent once by a filler that says twice that they are there', async () => {
    await upToDigits('right');
    const el = digits();
    act(() => {
      el.value = '246810';
      for (const _ of [1, 2]) el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(await said()).toBe('验证失败，验证码已过期或密码错误');
    expect(tried).toHaveLength(1);
  });

  it('stay in hand when a filler ends on the password', async () => {
    await upToDigits('right');
    write(digits(), '246810');
    act(() => field('密码').focus());
    expect(digits().value).toBe('246810');
    await said();
    act(() => field('密码').focus());
    await waitFor(() => expect(line()).toBe('code'));
  });

  it('are asked for again after the password was changed', async () => {
    await upToDigits('wrong');
    write(digits(), '111');
    press('ArrowUp');
    expect([line(), field('密码').value, digits().value]).toEqual(['password', 'wrong', '']);
    write(field('密码'), 'right');
    press('Enter');
    write(digits(), '222222');
    await waitFor(() =>
      expect(tried).toEqual([{ username: 'admin', password: 'right', twoFactorCode: '222222' }]),
    );
  });
});
