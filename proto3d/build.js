const fs=require('fs');require('esbuild').buildSync({entryPoints:['src/main.js'],bundle:true,minify:true,format:'iife',outfile:'dist/bundle.js',target:'es2020',legalComments:'none'});
const js=fs.readFileSync('dist/bundle.js','utf8').replace(/<\/script/gi,'<\\/script');
const html=fs.readFileSync('src/page.html','utf8').split('<script>/*BUNDLE*/</script>').join('<script>'+js+'</script>');
fs.writeFileSync('dist/3d.html',html);fs.copyFileSync('dist/3d.html','../3d.html');console.log((html.length/1024|0)+' KB');
