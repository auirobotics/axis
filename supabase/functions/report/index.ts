import { PDFDocument, rgb } from 'npm:pdf-lib@1.17.1';
import { ImageMagick, initializeImageMagick, MagickFormat } from 'npm:@imagemagick/magick-wasm@0.0.35';
import fontkit from 'npm:@pdf-lib/fontkit@1.1.1';
import { caller, hex, response, service, setting } from '../_shared/services.ts';
import { readMedia } from '../_shared/r2.ts';

let imageRuntime: Promise<void> | undefined;
async function reportPhoto(webp: Uint8Array) {
  imageRuntime ??= Deno.readFile(new URL('magick.wasm',import.meta.resolve('npm:@imagemagick/magick-wasm@0.0.35')))
    .then(wasm => initializeImageMagick(wasm));
  await imageRuntime;
  return await ImageMagick.read(webp,(image) => image.write(MagickFormat.Jpeg,result => Uint8Array.from(result)));
}

function formatAmount(amount: number) {
  return (amount / 100).toLocaleString('en-GB',{ minimumFractionDigits: 2,maximumFractionDigits: 2 }) + ' MAD';
}

Deno.serve(async request => {
  const origin = new URL(setting('AXIS_SITE_URL')).origin;
  if (request.headers.get('Origin') !== origin) return response(403,{});
  if (request.method === 'OPTIONS') return response(204,null,origin);
  if (request.method !== 'POST') return response(405,{},origin);
  try {
    const raw = await request.text();
    if (raw.length > 2048) return response(413,{},origin);
    const input = JSON.parse(raw);
    const user = caller(request);
    const context = await user.rpc('axis_context');
    if (context.error || !context.data?.board) return response(403,{},origin);
    const financial = input.financial === true;
    const report = await user.rpc('sponsor_report_payload', {
      company_id: input.company, from_day: input.from, to_day: input.through, financial,
    });
    if (report.error || !report.data) return response(404,{},origin);
    const value = report.data;
    const assets = new URL('./assets/',import.meta.url);
    const [bodyFile,titleFile,logoFile] = await Promise.all([
      Deno.readFile(new URL('dm-sans-regular.ttf',assets)), Deno.readFile(new URL('montserrat-semibold.ttf',assets)),
      Deno.readFile(new URL('aui-robotics-club-logo-black.png',assets)),
    ]);
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    const body = await pdf.embedFont(bodyFile,{ subset: true });
    const heading = await pdf.embedFont(titleFile,{ subset: true });
    const artwork = await pdf.embedPng(logoFile);
    const black = rgb(0,0,0);
    let page = pdf.addPage([595,842]);
    let y = 736;
    const header = () => {
      const size = artwork.scale(175/artwork.width);
      page.drawImage(artwork,{ x: 48,y: 781,width: size.width,height: size.height });
    };
    header();
    function line(text: string,size = 11,title = false) {
      if (title && size === 14) y -= 8;
      const font = title ? heading : body;
      let pending = '';
      const lines: string[] = [];
      for (const word of String(text).replace(/[\r\n\t]+/g,' ').split(' ')) {
        if (font.widthOfTextAtSize(pending + ' ' + word,size) > 485 && pending) {
          lines.push(pending); pending = '';
        }
        if (font.widthOfTextAtSize(word,size) > 485) {
          for (const symbol of word) {
            if (font.widthOfTextAtSize(pending + symbol,size) > 485) { lines.push(pending); pending = ''; }
            pending += symbol;
          }
        } else pending += (pending ? ' ' : '') + word;
      }
      lines.push(pending);
      for (const row of lines) {
        if (y < 64) { page = pdf.addPage([595,842]); y = 736; header(); }
        page.drawText(row,{ x: 48,y,size,font,color: black }); y -= size + 7;
      }
    }
    line(financial ? 'Financial sponsor report' : 'Sponsor progress summary',23,true);
    if (financial) {
      line(value.company || '',15,true);
      line(value.from + ' to ' + value.through);
      line('Funded projects and sources',14,true);
      for (const funding of value.funded || []) line(funding.project + ' · ' + funding.source);
      if (!value.funded?.length) line('No allocations in this period.');
    }
    line('Approved project progress',14,true);
    if (value.as_of) line('As of ' + value.as_of.slice(0,10));
    for (const project of value.projects || []) line(project.name + ' · ' + project.done + ' of ' + project.total + ' milestones');
    if (!value.projects?.length) line('No approved progress snapshots.');
    if (!financial) {
      for (const entry of value.journal || []) { line(entry.title,12,true); line(entry.excerpt); }
      for (const person of value.people || []) line(person.name + ' · ' + person.contribution);
    }
    line('Approved photos',14,true);
    for (const photo of value.images || []) {
      const allowed = await user.rpc('sponsor_asset_allowed',{ asset_id: photo.asset });
      if (allowed.error || !allowed.data) continue;
      const object = await service().rpc('sponsor_asset_object',{ asset_id: photo.asset });
      if (!object.data || object.error) continue;
      const webp = await readMedia(object.data.key,object.data.bytes);
      const verified = await user.rpc('sponsor_asset_allowed',{ asset_id: photo.asset });
      if (verified.error || !verified.data ||
        hex(new Uint8Array(await crypto.subtle.digest('SHA-256',webp))) !== object.data.digest) continue;
      const picture = await pdf.embedJpg(await reportPhoto(webp));
      const size = picture.scaleToFit(465,240);
      if (y < size.height + 85) { page = pdf.addPage([595,842]); y = 736; header(); }
      page.drawImage(picture,{ x: 48,y: y-size.height,width: size.width,height: size.height });
      y -= size.height + 16;
      line(photo.alt);
    }
    if (!value.images?.length) line('No approved photos.');
    if (financial) {
      line('Dated expenses and reversals',14,true);
      for (const expense of value.expenses || []) {
        line(expense.spent + ' · ' + expense.project + ' · ' + expense.description + ' · ' + formatAmount(expense.amount));
      }
      if (!value.expenses?.length) line('No expenses in this period.');
      line('Net total · ' + formatAmount(value.total),14,true);
    }
    const pages = pdf.getPages();
    pages.forEach((sheet,index) => {
      const number = 'Page ' + (index + 1) + ' of ' + pages.length;
      sheet.drawText(number,{ x: 547-body.widthOfTextAtSize(number,9),y: 35,size: 9,font: body,color: black });
    });
    const verified = await user.rpc('sponsor_report_payload', {
      company_id: input.company,from_day: input.from,to_day: input.through,financial,
    });
    if (verified.error || JSON.stringify(verified.data) !== JSON.stringify(value)) return response(409,{},origin);
    return new Response(Uint8Array.from(await pdf.save()),{ headers: {
      'Content-Type': 'application/pdf','Cache-Control': 'no-store','Access-Control-Allow-Origin': origin,'Vary': 'Origin',
    } });
  } catch {
    return response(422,{ error: 'Report unavailable.' },origin);
  }
});
