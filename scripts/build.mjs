import {mkdir,rm,copyFile,cp} from 'node:fs/promises';
await rm('dist',{recursive:true,force:true});await mkdir('dist',{recursive:true});
for(const file of ['index.html'])await copyFile(file,'dist/'+file);
for(const dir of ['painel','experimente','assets','laboratorio','configurar'])await cp(dir,'dist/'+dir,{recursive:true});
console.log('Publicação preparada em dist/ — somente arquivos públicos.');
