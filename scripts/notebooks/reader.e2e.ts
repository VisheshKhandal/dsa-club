import { test, expect, type Page } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
type Summary = { id: string; title: string; pages: number; role: string };
let state: { password: string; queueId: string };
test.beforeAll(async () => { state = JSON.parse(await readFile(".notebooks/qa-state.json","utf8")); });
test.beforeEach(async ({page,baseURL}) => {
  const csrf = await (await page.request.get("/api/auth/csrf")).json();
  const result = await page.request.post("/api/auth/callback/credentials", { maxRedirects:0, form:{csrfToken:csrf.csrfToken,email:"notebook-learner@example.test",password:state.password,callbackUrl:new URL("/learn",baseURL).href} });
  expect(result.status()).toBe(302);
});
const reader = (page: Page) => page.getByRole("dialog",{name:"DSA Club PDF reader"});
async function ready(page: Page, number: number) {
  const article = reader(page).locator('[data-pdf-page="'+number+'"]');
  await expect(article).toHaveAttribute("data-render-state","ready",{timeout:60000});
  await expect.poll(()=>article.locator("canvas").evaluate(n=>(n as HTMLCanvasElement).width)).toBeGreaterThan(0);
  return article;
}
async function jump(page: Page, number: number) {
  await expect.poll(()=>reader(page).locator('[data-pdf-page]').count(),{timeout:60000}).toBeGreaterThan(0);
  const field=reader(page).getByRole("spinbutton",{name:"Go to PDF page"});
  await field.fill(String(number)); await field.press("Enter"); await ready(page,number);
}
test("every topic has full PDFs and every unique original renders its first and last page",async({page},info)=>{
  test.skip(info.project.name==="phone","Every original is decoded on desktop; responsive tools are checked separately on phone.");
  const snapshot=JSON.parse(await readFile(".notebooks/qa-content.json","utf8")) as {topics:{slug:string}[]};
  const books=new Map<string,Summary>();
  for(const topic of snapshot.topics) {
    const response=await page.request.get("/api/notebooks?type=topic&slug="+topic.slug);expect(response.status()).toBe(200);
    const data=await response.json();expect(data.notebooks.length,topic.slug).toBeGreaterThan(0);
    for(const book of data.notebooks as Summary[]) { expect(book.pages).toBeGreaterThan(1);books.set(book.id,book); }
  }
  expect(books.size).toBe(24);
  for(const book of books.values()) {
    await page.goto("/learn/notes/"+book.id+"?notesPage=1",{waitUntil:"domcontentloaded"});
    await expect(reader(page).getByRole("heading",{name:book.title,exact:true,level:2})).toBeVisible({timeout:60000});
    await ready(page,1); await jump(page,book.pages);
    await expect(reader(page).getByRole("button",{name:"Next PDF page"})).toBeDisabled();
    await expect.poll(()=>reader(page).locator("canvas").count()).toBeLessThan(9);
    console.info("Decoded complete original:",book.title,"first + last of",book.pages);
  }
});
test("topic entry points choose their own original PDF, preserve all pages and restore task focus",async({page},info)=>{
  const events:string[]=[];page.on("request",r=>{if(r.url().includes("/api/notebooks/"))events.push(r.url());});
  const metrics:unknown[]=[];
  const cases=[["arrays","Arrays",26],["strings","Strings",26],["binary-search-tree","Binary Search Trees",30],["sorting-algorithms","Sorting",26]] as const;
  for(const [slug,title,pages] of cases) {
    await page.goto("/learn/topics/"+slug,{waitUntil:"domcontentloaded"});
    await page.getByRole("tab",{name:"Field Notes",exact:true}).click();
    const trigger=page.getByRole("button",{name:"Open "+title+" PDF",exact:true});await expect(trigger).toBeVisible({timeout:60000});const started=Date.now();await trigger.click();
    await jump(page,1);
    metrics.push({topic:slug,fullPages:pages,firstRenderMs:Date.now()-started,canvas:await reader(page).locator('[data-pdf-page="1"] canvas').boundingBox(),activeCanvases:await reader(page).locator('canvas').count()});
    await expect(reader(page).getByText("of "+pages,{exact:true})).toBeVisible();
    await jump(page,pages);
    const close=reader(page).getByRole("button",{name:"Close PDF and return to task"}),box=await close.boundingBox();
    expect(box!.y).toBeGreaterThanOrEqual(0);
    await page.screenshot({path:".notebooks/full-pdf-"+info.project.name+"-"+slug+".png"});
    await page.goBack();await expect(reader(page)).toHaveCount(0);await expect(trigger).toBeFocused();
    await expect(page).toHaveURL(new RegExp("/learn/topics/"+slug+"$"));
  }
  expect(events.some(u=>u.includes("mode=pdf"))).toBe(true);expect(events.some(u=>u.includes("mode=image")||u.includes(".webp"))).toBe(false);
  await writeFile('.notebooks/full-pdf-metrics-'+info.project.name+'.json',JSON.stringify(metrics,null,2));
});
test("PDF tools support complete-document search, zoom, rotate, page bookmarks and close/reopen",async({page},info)=>{
  await page.goto("/learn/topics/arrays",{waitUntil:"domcontentloaded"});await page.getByRole("tab",{name:"Field Notes",exact:true}).click();
  const trigger=page.getByRole("button",{name:"Open Arrays PDF",exact:true});await trigger.click();await jump(page,1);
  await reader(page).getByRole("button",{name:"Search complete PDF"}).click();
  await reader(page).getByRole("textbox",{name:"Search text in PDF"}).fill("array");
  const results=reader(page).getByRole("tabpanel",{name:"find"});
  await expect(results.getByRole("button").first()).toBeVisible({timeout:60000});await results.getByRole("button").first().click();
  if(info.project.name!=="phone")await reader(page).getByRole("button",{name:"Close Study Desk"}).click();
  await jump(page,2);const article=await ready(page,2);const before=await article.locator("canvas").getAttribute("width");
  await reader(page).getByRole("button",{name:"Zoom in",exact:true}).click();
  await expect.poll(()=>article.locator("canvas").getAttribute("width")).not.toBe(before);await ready(page,2);
  await reader(page).getByRole("button",{name:"Rotate page clockwise"}).click();await ready(page,2);
  await expect.poll(()=>article.locator("canvas").evaluate(n=>(n as HTMLCanvasElement).width/(n as HTMLCanvasElement).height)).toBeGreaterThan(1);
  await reader(page).getByRole("button",{name:"Rotate page clockwise"}).click();await reader(page).getByRole("button",{name:"Rotate page clockwise"}).click();await reader(page).getByRole("button",{name:"Rotate page clockwise"}).click();
  await jump(page,26);
  if(await reader(page).getByRole("button",{name:"Remove page bookmark",exact:true}).count())await reader(page).getByRole("button",{name:"Remove page bookmark",exact:true}).click();
  await reader(page).getByRole("button",{name:"Bookmark current page",exact:true}).click();
  await reader(page).getByRole("button",{name:"Open PDF contents"}).click();
  await expect(reader(page).getByRole("button",{name:"Page 26",exact:true})).toBeVisible();
  if(info.project.name!=="phone")await reader(page).getByRole("button",{name:"Close Study Desk"}).click();else await reader(page).getByRole("button",{name:"Close Study Desk"}).click();
  await reader(page).getByRole("button",{name:"Close PDF and return to task"}).click();await expect(reader(page)).toHaveCount(0);
  await trigger.click();await ready(page,26);await expect(reader(page).getByRole("spinbutton",{name:"Go to PDF page"})).toHaveValue("26");
  await expect(reader(page).getByRole("button",{name:"Remove page bookmark",exact:true})).toBeVisible();
});
test("Study Desk exposes genuine practice links without solving work and review keeps its answer boundary",async({page})=>{
  await page.goto("/practice/problems/two-sum",{waitUntil:"domcontentloaded"});
  await expect(page.getByRole("button",{name:/Field Notes/})).toHaveCount(0);
  await page.goto("/revision/session/"+state.queueId,{waitUntil:"domcontentloaded"});
  const evidence=await(await page.request.get("/api/v1/revision/"+state.queueId+"/evidence")).json();
  if(!evidence.committedAt) {await page.getByRole("button",{name:"Missed",exact:true}).click();await page.getByRole("button",{name:/Commit recall and continue/}).click();}
  await expect(page.getByRole("heading",{name:"Field Notes",exact:true})).toBeVisible();
  const response=await page.request.get("/api/notebooks?type=topic&slug=arrays"),books=(await response.json()).notebooks as Summary[];
  await page.goto("/learn/notes/"+books[0].id+"?notesPage=1",{waitUntil:"domcontentloaded"});await ready(page,1);
  await reader(page).getByRole("button",{name:"Toggle DSA Club Study Desk"}).click();
  if(!await reader(page).getByRole("tab",{name:"practice",exact:true}).isVisible())await reader(page).getByRole("button",{name:"Toggle DSA Club Study Desk"}).click();
  await reader(page).getByRole("tab",{name:"practice",exact:true}).click();
  await expect(reader(page).getByRole("link",{name:"Original problem on LeetCode ↗"}).first()).toBeVisible();
  await reader(page).getByRole("button",{name:"Practice in DSA Club →"}).first().click();
  await expect(page).toHaveURL(/\/practice\/problems\//,{timeout:60000});
});
test("PDF loading failure retries and protected originals do not leak through old routes",async({page,baseURL})=>{
  const data=await(await page.request.get("/api/notebooks?type=topic&slug=strings")).json();const id=data.notebooks[0].id;
  let fail=true;await page.route("**/api/notebooks/**",async route=>{
    if(new URL(route.request().url()).searchParams.get("mode")==="pdf"&&fail){fail=false;await route.fulfill({status:503,contentType:"application/json",body:'{"error":"unavailable"}'});return;}await route.continue();
  });
  await page.goto("/learn/notes/"+id+"?notesPage=1",{waitUntil:"domcontentloaded"});
  await expect(reader(page).getByRole("button",{name:"Retry PDF",exact:true})).toBeVisible({timeout:60000});await reader(page).getByRole("button",{name:"Retry PDF",exact:true}).click();await ready(page,1);
  expect((await page.request.get("/api/notebooks/"+id+"?mode=download")).status()).toBe(403);
  expect((await page.request.get("/api/notebooks/"+id+"?mode=image&page=1")).status()).toBe(404);
  const anonymous=await page.context().browser()!.newContext();
  expect((await anonymous.request.get(new URL("/api/notebooks/"+id+"?mode=pdf",baseURL).href,{headers:{range:"bytes=0-4"}})).status()).toBe(401);await anonymous.close();
  expect((await page.request.get("/DSA%20master/DSA_Interview_Question_Bank_Evidence_Audit.pdf")).status()).toBe(404);
});
