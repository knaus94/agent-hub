import { expect, test } from '@playwright/test';
import { composer, listed, login, pane, sendIn, startChat } from './helpers.mjs';

// Chats side by side on a wide screen: 1920 pixels hold three panes beside the list.

test.beforeEach(async ({ page }) => login(page));

const panes = (page) => page.locator('.pane');
const rowOf = (page, title) => page.locator('.session-list-row').filter({ has: page.getByTitle(title, { exact: true }) });

test('two chats work at once, each in its own pane', async ({ page }) => {
   await startChat(page, 'левый');
   await startChat(page, 'правый');
   await listed(page, 'левый').click({ modifiers: ['ControlOrMeta'] });
   await expect(panes(page)).toHaveCount(2);
   const left = pane(page, 'правый');
   const right = pane(page, 'левый');

   await sendIn(right, 'slow один');
   await sendIn(left, 'slow два');
   await expect(right.getByText('готово: slow один')).toBeVisible();
   await expect(left.getByText('готово: slow два')).toBeVisible();
   await expect(right.getByText('slow два')).toHaveCount(0);
   await expect(left.getByText('slow один')).toHaveCount(0);

   await sendIn(right, 'ask справа');
   await sendIn(left, 'ask слева');
   await left.getByRole('button', { name: 'Разрешить' }).click();
   await expect(left.getByText('Выбрано: allow')).toBeVisible();
   await expect(right.getByRole('button', { name: 'Разрешить' })).toBeVisible();
   await right.getByRole('button', { name: 'Запретить' }).click();
   await expect(right.getByText('Выбрано: deny')).toBeVisible();
});

test('panes open beside while there is room and follow the width', async ({ page }) => {
   for (const title of ['раз', 'два', 'три', 'четыре']) await startChat(page, title);
   // The last chat is listed a moment after it opens; rows moving down then would slip out from under the pointer.
   await expect(rowOf(page, 'четыре')).toBeVisible();
   for (const title of ['раз', 'два']) {
      await rowOf(page, title).hover();
      await rowOf(page, title).getByRole('button', { name: 'Открыть рядом' }).click();
   }
   await expect(panes(page)).toHaveCount(3);
   await rowOf(page, 'три').hover();
   await expect(rowOf(page, 'три').getByRole('button', { name: 'Открыть рядом' })).toHaveCount(0);
   // Every pane shows its own chat.
   for (const title of ['четыре', 'раз', 'два']) await expect(pane(page, title).getByText(`Ответ: ${title}`)).toBeVisible();

   await page.setViewportSize({ width: 1280, height: 900 });
   await expect(panes(page)).toHaveCount(2);
   await expect(pane(page, 'два')).toBeVisible();
   await page.setViewportSize({ width: 1920, height: 1080 });
   await expect(panes(page)).toHaveCount(3);
   await expect(pane(page, 'раз').getByText('Ответ: раз')).toBeVisible();
});

test('a chat dragged from the list goes beside a pane or in its place', async ({ page }) => {
   for (const title of ['альфа', 'бета', 'гамма']) await startChat(page, title);
   const target = pane(page, 'гамма');
   const box = await target.boundingBox();
   await listed(page, 'альфа').dragTo(target, { targetPosition: { x: box.width - 20, y: box.height / 2 } });
   await expect(panes(page)).toHaveCount(2);
   await expect(panes(page).nth(1).getByRole('heading', { name: 'альфа', exact: true })).toBeAttached();

   const half = await pane(page, 'гамма').boundingBox();
   await listed(page, 'бета').dragTo(pane(page, 'гамма'), { targetPosition: { x: half.width / 2, y: half.height / 2 } });
   await expect(panes(page)).toHaveCount(2);
   await expect(pane(page, 'бета').getByText('Ответ: бета')).toBeVisible();
   await expect(pane(page, 'гамма')).toHaveCount(0);
   // The chat is not typed into the composer it was dropped over.
   await expect(composer(pane(page, 'бета'))).toHaveValue('');
});

test('the pane in use takes the list, the address and a new chat; panes close', async ({ page }) => {
   for (const title of ['север', 'юг', 'запад']) await startChat(page, title);
   await listed(page, 'север').click({ modifiers: ['ControlOrMeta'] });
   await pane(page, 'запад').getByText('Ответ: запад').click();
   await expect(page).toHaveURL(new RegExp(`#/s/`));
   const westUrl = page.url();
   await listed(page, 'юг').click();
   await expect(pane(page, 'юг')).toBeVisible();
   await expect(pane(page, 'запад')).toHaveCount(0);
   await expect(pane(page, 'север')).toBeVisible();
   expect(page.url()).not.toBe(westUrl);

   await pane(page, 'юг').getByRole('link', { name: 'Новый чат' }).click();
   await expect(page.locator('.pane .new-chat')).toHaveCount(1);
   await expect(panes(page)).toHaveCount(2);
   await startChat(page, 'восток');
   await expect(pane(page, 'восток').getByText('Ответ: восток')).toBeVisible();
   await expect(pane(page, 'север')).toBeVisible();

   await pane(page, 'восток').getByRole('button', { name: 'Закрыть панель' }).click();
   await expect(panes(page)).toHaveCount(1);
   await expect(pane(page, 'север')).toBeVisible();
   await expect(page.getByRole('button', { name: 'Закрыть панель' })).toHaveCount(0);
});

test('the panes and their widths come back after a reload', async ({ page }) => {
   for (const title of ['до', 'после']) await startChat(page, title);
   await listed(page, 'до').click({ modifiers: ['ControlOrMeta'] });
   const border = page.getByRole('separator', { name: 'Граница между чатами' });
   await expect(border).toHaveAttribute('aria-valuenow', '50');
   await border.focus();
   await page.keyboard.press('ArrowRight');
   await page.keyboard.press('ArrowRight');
   await expect(border).toHaveAttribute('aria-valuenow', '60');

   await page.reload();
   await expect(panes(page)).toHaveCount(2);
   await expect(pane(page, 'до').getByText('Ответ: до')).toBeVisible();
   await expect(pane(page, 'после').getByText('Ответ: после')).toBeVisible();
   await expect(page.getByRole('separator', { name: 'Граница между чатами' })).toHaveAttribute('aria-valuenow', '60');
});

test('the panes come back whole from the bare address', async ({ page }) => {
   for (const title of ['утро', 'вечер']) await startChat(page, title);
   await listed(page, 'утро').click({ modifiers: ['ControlOrMeta'] });
   const address = page.url();
   await page.goto('/');
   await expect(panes(page)).toHaveCount(2);
   await expect(pane(page, 'утро').getByText('Ответ: утро')).toBeVisible();
   await expect(pane(page, 'вечер').getByText('Ответ: вечер')).toBeVisible();
   await expect(page).toHaveURL(address);
});

test('a pane loads older entries of a long chat', async ({ page }) => {
   await startChat(page, 'many шаги');
   await expect(page.getByRole('main').getByText('Все шаги сделаны')).toBeVisible();
   await startChat(page, 'короткий');
   await listed(page, 'many шаги').click({ modifiers: ['ControlOrMeta'] });
   const long = pane(page, 'many шаги');
   await expect(long.getByText('Шаг 120', { exact: true })).toBeVisible();
   await expect(long.getByText('Шаг 1', { exact: true })).toHaveCount(0);
   await expect
      .poll(async () => {
         await long.locator('.timeline').evaluate((element) => element.scrollTo({ top: 0 }));
         return long.getByText('Шаг 1', { exact: true }).count();
      })
      .toBeGreaterThan(0);
   await expect(pane(page, 'короткий').getByText('Шаг 1', { exact: true })).toHaveCount(0);
});

test('the list is put away for room, slides in over the chats and is pinned back', async ({ page }) => {
   for (const title of ['простор', 'второй простор', 'третий простор', 'четвёртый простор']) await startChat(page, title);
   await page.getByRole('button', { name: 'Скрыть список чатов' }).click();
   await expect(page.locator('.hub-page-sidebar')).toHaveCount(0);
   await page.reload();
   await expect(page.locator('.hub-page-sidebar')).toHaveCount(0);
   // Without the list 1920 pixels hold four panes; the list slides in over them and does not take their room.
   for (const title of ['простор', 'второй простор', 'третий простор']) {
      await page.getByRole('button', { name: 'Показать список чатов' }).click();
      await listed(page, title).click({ modifiers: ['ControlOrMeta'] });
      await expect(page.getByRole('dialog', { name: 'Чаты' })).toBeHidden();
   }
   await expect(panes(page)).toHaveCount(4);
   await page.getByRole('button', { name: 'Показать список чатов' }).click();
   await page.getByRole('button', { name: 'Закрепить список чатов' }).click();
   await expect(page.locator('.hub-page-sidebar')).toBeVisible();
   await expect(panes(page)).toHaveCount(3);
});

test('sending from further up brings the view down to the answer', async ({ page }) => {
   await startChat(page, 'many длинный');
   await expect(page.getByRole('main').getByText('Все шаги сделаны')).toBeVisible();
   await page.locator('.timeline').evaluate((element) => element.scrollTo({ top: 0 }));
   await expect(page.getByRole('main').getByText('Все шаги сделаны')).not.toBeInViewport();
   await sendIn(page.getByRole('main'), 'вниз');
   await expect(page.getByRole('main').getByText('Ответ: вниз')).toBeInViewport();
});
