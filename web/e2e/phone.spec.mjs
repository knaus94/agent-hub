import { devices, expect, test } from '@playwright/test';
import { composer, login, startChat } from './helpers.mjs';

// A phone shows one chat, with the list behind the menu and nothing to split with.

test('a phone keeps one chat on screen', async ({ page }) => {
   await login(page);
   await startChat(page, 'телефон');
   await expect(page.getByRole('main').getByText('Ответ: телефон')).toBeVisible();
   await expect(page.locator('.pane')).toHaveCount(1);
   await expect(page.getByRole('button', { name: 'Закрыть панель' })).toHaveCount(0);
   await page.getByRole('button', { name: 'Меню' }).click();
   await expect(page.getByRole('link', { name: /телефон/ })).toBeVisible();
   await expect(page.getByRole('button', { name: 'Открыть рядом' })).toHaveCount(0);
});

test('two phones share the queue and can steer before the queued turns', async ({ page, browser, baseURL }) => {
   await login(page);
   await startChat(page, 'ask очередь');
   const url = page.url();
   const queue = (phone) => phone.getByRole('list', { name: 'Очередь сообщений' });
   for (const text of ['первое', 'срочная поправка', 'последнее']) {
      await composer(page).fill(text);
      await page.getByRole('button', { name: 'Добавить в очередь' }).click();
      await expect(queue(page).getByText(text, { exact: true })).toBeVisible();
   }

   const other = await browser.newPage({ ...devices['iPhone 15'], baseURL });
   try {
      await login(other);
      await other.goto(url);
      await expect(queue(other).getByRole('listitem')).toHaveCount(3);
      const correction = queue(other).getByRole('listitem').filter({ hasText: 'срочная поправка' });
      await correction.getByRole('button', { name: 'Редактировать сообщение' }).click();
      await queue(other).getByRole('textbox').fill('обновлённая поправка');
      await queue(other).getByRole('button', { name: 'Сохранить' }).click();
      await expect(queue(page).getByText('обновлённая поправка')).toBeVisible();
      await queue(other)
         .getByRole('listitem')
         .filter({ hasText: 'обновлённая поправка' })
         .getByRole('button', { name: 'Отправить сейчас' })
         .click();
      await expect(queue(page).getByRole('listitem')).toHaveCount(2);
      await expect(page.locator('.user-message[data-steer=true]')).toContainText('обновлённая поправка');
      await page.close();

      await other.getByRole('button', { name: 'Разрешить' }).click();
      await expect(other.getByRole('main').getByText('Ответ: последнее', { exact: true })).toBeVisible();
      await expect(other.locator('.user-message-bubble')).toHaveText(['ask очередь', 'обновлённая поправка', 'первое', 'последнее']);
      await expect(queue(other)).toHaveCount(0);
   } finally {
      await other.close();
   }
});
