import { useRef, useState } from 'react';
import { canvasBlob, downloadFile, drawPlan, jsonPlan, makePdf, outputName } from './output';
import type { Plan } from './model';
import type { Theme } from './theme';

export function ExportDialog({plan,theme,capture3D}:{plan:Plan;theme:Theme;capture3D:(()=>Promise<Blob>)|null}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [orientation,setOrientation]=useState<'portrait'|'landscape'>('portrait');
  const [include3D,setInclude3D]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');

  async function output(type:'json'|'png'|'3d'|'pdf'){
    setBusy(true);setMessage('ファイルを作成中です。');
    try{
      let blob:Blob;
      if(type==='json')blob=new Blob([jsonPlan(plan)],{type:'application/json;charset=utf-8'});
      else if(type==='png')blob=await canvasBlob(drawPlan(plan,theme));
      else if(type==='3d'){
        if(!capture3D)throw Error('3D画面を開いてから実行してください。');
        blob=await capture3D();
      }else blob=await makePdf(plan,orientation,theme,include3D&&capture3D?await capture3D():undefined);
      downloadFile(blob,outputName(plan.name)+(type==='3d'?'-3D.png':'.'+type));
      setMessage('ファイルを出力しました。');
    }catch(error){setMessage(error instanceof Error?error.message:'ファイルを出力できませんでした。');}
    finally{setBusy(false);}
  }
  return <>
    <button className="soft export-trigger" onClick={()=>{setMessage('');dialog.current?.showModal();}}>出力</button>
    <dialog className="credits-dialog output-dialog" ref={dialog} aria-labelledby="export-title">
      <h2 id="export-title">間取りを出力</h2>
      <fieldset disabled={busy}>
        <h3>編集データと画像</h3>
        <div className="home-actions">
          <button className="soft" onClick={()=>void output('json')}>JSON</button>
          <button className="soft" onClick={()=>void output('png')}>2D PNG</button>
          <button className="soft" disabled={!capture3D} onClick={()=>void output('3d')}>現在の3D PNG</button>
        </div>
        {!capture3D&&<p className="helper">3D画像は「3D」を開くと出力できます。</p>}
        <h3>PDF</h3>
        <label className="inspector-select">A4の向き<select value={orientation} onChange={event=>setOrientation(event.target.value as 'portrait'|'landscape')}>
          <option value="portrait">縦</option><option value="landscape">横</option>
        </select></label>
        {capture3D&&<label className="toggle"><span>現在の3D画像を含める</span><input type="checkbox" checked={include3D} onChange={event=>setInclude3D(event.target.checked)}/></label>}
        <button className="primary" onClick={()=>void output('pdf')}>PDFを作成</button>
      </fieldset>
      <p role="status">{message}</p>
      <form method="dialog"><button className="soft">閉じる</button></form>
    </dialog>
  </>;
}
