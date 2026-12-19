// Repackage the existing report mascot as a multi-resolution Windows icon.
// Run with Node, sharp and the x86-64 GNU windres tool on PATH.
const fs = require('node:fs');
const { resolve } = require('node:path');
const { execFileSync } = require('node:child_process');
const sharp = require('sharp');

async function build() {
  const root=resolve(__dirname,'..');
  const resources=resolve(__dirname,'resources');
  const source=fs.readFileSync(resolve(__dirname,'cli.go'),'utf8');
  const version=source.match(/^const version = "(\d+\.\d+\.\d+)"/m)?.[1];
  if(!version)throw Error('Missing product version');
  const mascot=await sharp(resolve(root,'annual/assets/images/poro.webp')).trim().png().toBuffer();
  const sizes=[16,20,24,32,40,48,64,96,128,256];
  const header=Buffer.alloc(6+16*sizes.length);
  header.writeUInt16LE(1,2);
  header.writeUInt16LE(sizes.length,4);
  let offset=header.length;
  const chunks=[header];
  for(const [index,size] of sizes.entries()){
    const data=await sharp(mascot).resize(size,size,{fit:'contain',background:'#00000000'}).png().toBuffer();
    const entry=6+index*16;
    header[entry]=header[entry+1]=size%256;
    header.writeUInt16LE(1,entry+4);
    header.writeUInt16LE(32,entry+6);
    header.writeUInt32LE(data.length,entry+8);
    header.writeUInt32LE(offset,entry+12);
    chunks.push(data);
    offset+=data.length;
  }
  fs.writeFileSync(resolve(resources,'LOLReport.ico'),Buffer.concat(chunks));
  const rc=fs.readFileSync(resolve(resources,'LOLReport.rc'),'utf8')
    .replaceAll('VERSION_NUMBER',version.replaceAll('.',',')+',0')
    .replaceAll('VERSION_STRING',version);
  execFileSync('windres',['--target=pe-x86-64','-J','rc','-O','coff','-o',resolve(root,'desktop_windows_amd64.syso')],
    {cwd:resources,input:rc,windowsHide:true});
  console.log('Built Windows resources for LOLReport '+version);
}
build().catch(error=>{console.error(error.message);process.exitCode=1;});
