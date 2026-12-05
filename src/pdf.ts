export async function readPdf(file:File){
 const pdfjs=await import('pdfjs-dist');
 const worker=await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
 pdfjs.GlobalWorkerOptions.workerSrc=worker.default;
 const task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false});
 try{const doc=await task.promise;if(doc.numPages>500)throw Error('PDF exceeds 500 pages. Split it into chapters.');
 const sections:{title:string;text:string;start:number}[]=[];let total=0,empty=0;
 for(let n=1;n<=doc.numPages;n++){const page=await doc.getPage(n);const content=await page.getTextContent();const text=content.items.map(i=>'str' in i?i.str+(i.hasEOL?'\n':' '):'').join('').trim();page.cleanup();if(!text){empty++;continue}total+=text.length;if(total>1000000)throw Error('Extracted text exceeds the prototype limit. Split the PDF.');sections.push({title:'Page '+n,text,start:0});}
 if(!sections.length)throw Error('No selectable text found. OCR is not supported yet.');
 return {title:file.name,sections,emptyPages:empty};
 }finally{await task.destroy();}
}
