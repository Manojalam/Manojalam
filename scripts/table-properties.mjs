// Use the visible Table tab. The toolbar can also be mounted while another tab is open.
export async function openTableGroup(page, group) {
  const tab = await page.waitForSelector('#properties-tab-specific', { visible: true });
  if (await tab.evaluate(el => el.getAttribute('aria-selected') !== 'true')) await tab.click();
  const heading = `#properties-table-tools [data-table-group="${group}"] button.property-heading`;
  const button = await page.waitForSelector(heading, { visible: true });
  if (await button.evaluate(el => el.getAttribute('aria-expanded') === 'false')) await button.click();
  await page.waitForSelector(heading + '[aria-expanded="true"]', { visible: true });
}

export async function tableAction(page, group, name) {
  await openTableGroup(page, group);
  const button = await page.waitForSelector(`::-p-aria([name="${name}"][role="button"])`, { visible: true });
  await button.click();
}

export async function confirmTableAction(page, name) {
  await tableAction(page, 'danger', name);
  const confirmation = await page.waitForSelector('#properties-table-tools button[data-table-confirm]', { visible: true });
  await confirmation.click();
}
