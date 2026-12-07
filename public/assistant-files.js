/* Requirement files are read on demand in the browser. Structured Office files
   supply their document body only; the draft never contains the original binary. */
const StudioAssistantFiles = (() => {
  const accepted = '.txt,.md,.json,.docx,.pdf';
  const maxBytes = 6 * 1024 * 1024;
  const maxText = 60000;
  const maxXml = 3 * 1024 * 1024;
  const scriptURL = typeof document === 'undefined' ? null : document.currentScript?.src || document.baseURI;
  const formatError = () => new Error('Не удалось прочитать документ Word. Сохраните его как DOCX или TXT.');
  function clean(text) {
    return text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim();
  }
  function decode(bytes) {
    let enc='utf-8';
    if (bytes[0]===255 && bytes[1]===254) enc='utf-16le';
    if (bytes[0]===254 && bytes[1]===255) enc='utf-16be';
    try { return new TextDecoder(enc,{fatal:true}).decode(bytes); }
    catch { throw Error('Не удалось прочитать кодировку текста. Сохраните файл в UTF-8.'); }
  }
  function docxEntry(bytes) {
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const u16=offset=>view.getUint16(offset,true), u32=offset=>view.getUint32(offset,true);
    let end=bytes.length-22;
    while(end>=Math.max(0,bytes.length-65557) && u32(end)!==0x06054b50) end--;
    if(end<Math.max(0,bytes.length-65557)) throw formatError();
    const count=u16(end+10);
    if(count>2500) throw Error('В DOCX слишком много частей. Приложите текстовую выдержку.');
    let offset=u32(end+16);
    for(let i=0;i<count;i++) {
      if(offset+46>bytes.length || u32(offset)!==0x02014b50) throw formatError();
      const nameLen=u16(offset+28), next=offset+46+nameLen+u16(offset+30)+u16(offset+32);
      if(next>bytes.length) throw formatError();
      const name=new TextDecoder().decode(bytes.subarray(offset+46,offset+46+nameLen));
      if(name==='word/document.xml') {
        const size=u32(offset+24), compressed=u32(offset+20), method=u16(offset+10), local=u32(offset+42);
        if(u16(offset+8)&1) throw Error('DOCX защищён паролем. Приложите копию без пароля.');
        if(size>maxXml) throw Error('Основной текст DOCX слишком велик. Разделите требования на части.');
        if(![0,8].includes(method) || local+30>bytes.length || u32(local)!==0x04034b50) throw formatError();
        const start=local+30+u16(local+26)+u16(local+28);
        if(start+compressed>bytes.length || (method===0 && size!==compressed)) throw formatError();
        return {method,size,body:bytes.subarray(start,start+compressed)};
      }
      offset=next;
    }
    throw formatError();
  }
  async function docxText(bytes) {
    const entry=docxEntry(bytes);
    let body=entry.body;
    if(entry.method===8){
      if(typeof DecompressionStream==='undefined') throw Error('Этот браузер не поддерживает распаковку DOCX. Сохраните ТЗ в TXT.');
      const reader=new Blob([body]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const chunks=[]; let size=0;
      try{
        for(;;){
          const {done,value}=await reader.read();
          if(done)break;
          size+=value.byteLength;
          if(size>maxXml||size>entry.size){await reader.cancel();throw formatError();}
          chunks.push(value);
        }
      } catch { throw formatError(); }
      if(size!==entry.size)throw formatError();
      body=new Uint8Array(await new Blob(chunks).arrayBuffer());
    }
    const xml=decode(body);
    if(/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)) throw formatError();
    const doc=new DOMParser().parseFromString(xml,'application/xml');
    if(doc.getElementsByTagName('parsererror').length || doc.documentElement.localName!=='document')throw formatError();
    const paragraphs=doc.getElementsByTagNameNS('*','p'), lines=[];
    let row=null, cells=new Map();
    const flush=()=>{if(row&&cells.size)lines.push('| '+[...cells.values()].map(parts=>parts.join(' ')).join(' | ')+' |');};
    for(const paragraph of paragraphs) {
      let line='';
      for(const el of paragraph.getElementsByTagNameNS('*','*')) {
        if(el.localName==='t')line+=el.textContent;
        if(el.localName==='tab')line+='\t';
        if(el.localName==='br')line+='\n';
      }
      let parent=paragraph.parentElement,cell=null,currentRow=null;
      while(parent){
        if(parent.localName==='tc'&&!cell)cell=parent;
        if(parent.localName==='tr'){currentRow=parent;break;}
        parent=parent.parentElement;
      }
      if(currentRow!==row){flush();row=currentRow;cells=new Map();}
      if(cell&&row){
        if(!cells.has(cell))cells.set(cell,[]);
        if(line.trim())cells.get(cell).push(line.trim());
      }else if(line.trim())lines.push(line);
    }
    flush();
    return lines.join('\n');
  }
  async function pdfText(bytes) {
    if(!scriptURL)throw Error('Для чтения PDF откройте Studio в браузере.');
    let pdfjs;
    try {pdfjs=await import(new URL('vendor/pdfjs/pdf.min.mjs',scriptURL).href);}
    catch {throw Error('PDF-модуль не загрузился. Повторите загрузку файла или приложите DOCX либо TXT.');}
    pdfjs.GlobalWorkerOptions.workerSrc=new URL('vendor/pdfjs/pdf.worker.min.mjs',scriptURL).href;
    const task=pdfjs.getDocument({data:bytes,disableFontFace:true,useSystemFonts:false,isEvalSupported:false,useWasm:false,
      isOffscreenCanvasSupported:false,isImageDecoderSupported:false,stopAtErrors:true,verbosity:0});
    try {
      const pdf=await task.promise;
      if(pdf.numPages>100)throw Error('В PDF более 100 страниц. Приложите раздел с требованиями.');
      const pages=[];let length=0;
      for(let i=1;i<=pdf.numPages;i++){
        const page=await pdf.getPage(i), content=await page.getTextContent();
        const line=content.items.filter(item=>typeof item.str==='string').map(item=>item.str+(item.hasEOL?'\n':' ')).join('').trim();
        pages.push(line);page.cleanup();length+=line.length;
        if(length>maxText)throw Error('В документе более 60 000 символов. Разделите требования на части.');
      }
      const result=pages.join('\n').trim();
      if(!result)throw Error('У PDF нет текстового слоя. Приложите файл с распознанным текстом или вставьте требования в чат.');
      return result;
    }catch(error){
      if(error.name==='PasswordException')throw Error('PDF защищён паролем. Приложите копию без пароля.');
      if(error.name==='InvalidPDFException'||error.name==='UnknownErrorException')throw Error('Не удалось прочитать PDF. Приложите текстовую копию ТЗ.');
      throw error;
    }finally{await task.destroy();}
  }
  async function read(file) {
    const name=String(file?.name||'').split(/[\\/]/).pop(), ext=name.split('.').pop().toLowerCase();
    if(!accepted.split(',').includes('.'+ext))throw Error('Поддерживаются TXT, MD, JSON, DOCX и PDF с текстовым слоем.');
    if(!file.size)throw Error('Файл пуст.');
    if(file.size>maxBytes)throw Error('Размер файла превышает 6 МБ. Приложите раздел с требованиями.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    let text;
    if(ext==='docx')text=await docxText(bytes);
    else if(ext==='pdf')text=await pdfText(bytes);
    else {
      text=decode(bytes);
      if(ext==='json'){
        try {JSON.parse(text.replace(/^\uFEFF/,''));}
        catch {throw Error('В файле некорректный JSON. Исправьте синтаксис или приложите текст в TXT.');}
      }
    }
    text=clean(text);
    if(!text)throw Error('В файле нет текста для анализа.');
    if(text.length>maxText)throw Error('В документе более 60 000 символов. Разделите требования на части.');
    return {name,ext,text,size:file.size};
  }
  function buildIntent(message){
    const command=String(message||'').trim().replace(/[.!]+$/u,'').replace(/(?:[.,]\s*|\s+)без (?:вопросов|уточнений)$/iu,'').trim();
    const block=/^(?:реализуй|собери|дополни предложение|добавь к (?:плану|предложению))\s+блок(?:ом)?\s+([A-ZА-Я0-9]+)(?:\s+по (?:тому же |приложенному )?ТЗ)?$/iu.exec(command);
    if(block)return {kind:'block',id:block[1].toUpperCase()};
    if(/^(?:создай|сделай|собери|реализуй|добавь|построй)\s+(?:(?:все|весь|все необходимые|необходимый|необходимые|нужные)\s+)?(?:гш|ui|интерфейс|экраны|рабочие места)(?:\s+по (?:приложенному |исходному |тому же )?ТЗ)?$/iu.test(command))return {kind:'screens'};
    if(/^(?:реализуй|создай|собери) приложение по (?:приложенному |исходному )?(?:техническому заданию|ТЗ)(?: в черновике Studio)?$/iu.test(command))return {kind:'application'};
    return null;
  }
  // Only an explicitly labelled authoring appendix is executable as a reviewed proposal.
  function declaredChanges(files,intent){
    if(!intent||files?.length!==1)return null;
    const [file]=files;
    if(!/\.md$/i.test(file.name))return null;
    const appendix=file.text.split(/^## Спецификация для инструмента помощника[ \t]*$/mu);
    if(appendix.length!==2)return null;
    const sections=appendix[1].split(/^### Блок ([A-ZА-Я0-9]+)[ \t]*(?:·[^\n]*)?$/gmu);
    const changes={mode:'extend'},seen=new Set();
    let matched=false;
    for(let i=1;i<sections.length;i+=2){
      const id=sections[i];
      if(seen.has(id))return null;
      seen.add(id);
      if(intent.kind==='block'&&id!==intent.id)continue;
      const code=/^\s*`{3}json\n([\s\S]*?)\n`{3}\s*$/u.exec(sections[i+1]);
      if(!code)return null;
      let part;
      try{part=JSON.parse(code[1]);}catch{return null;}
      if(part?.mode!=='extend'||part.clarification||part.preset)return null;
      if(StudioAgentContract.validate(part).length)return null;
      for(const [key,value] of Object.entries(part)){
        if(key==='mode'||intent.kind==='screens'&&key!=='screens')continue;
        if(!Object.hasOwn(StudioAgentContract.authoringSchema.properties,key))return null;
        if(Array.isArray(value))changes[key]=[...(changes[key]||[]),...value];
        else if(Object.hasOwn(changes,key))return null;
        else changes[key]=value;
        matched=true;
      }
    }
    return matched?changes:null;
  }
  return {accepted,read,maxText,buildIntent,declaredChanges};
})();
if(typeof module!=='undefined' && module.exports)module.exports=StudioAssistantFiles;
