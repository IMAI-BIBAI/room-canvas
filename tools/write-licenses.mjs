import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export function dependencyNotices() {
  return {
    name: 'room-canvas-dependency-notices',
    generateBundle(_options, bundle) {
      const modules = new Set();
      for (const file of Object.values(bundle)) {
        if (file.type !== 'chunk') continue;
        for (const [id, data] of Object.entries(file.modules)) {
          if (!data.renderedLength) continue;
          const clean = id.replace(/^\0/,'').replaceAll('\\', '/');
          const match = clean.match(/^(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//);
          if (match) modules.add(match[1]);
        }
      }
      const notices = [...modules].sort().map(root => {
        const metadata = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
        const files = readdirSync(root).filter(name => /^(licen[cs]e|copying|notice)(\.|$)/i.test(name));
        if (!files.length && metadata.name === '@react-three/fiber' && metadata.version === '9.8.2') {
          return metadata.name + ' @ ' + metadata.version + '\n' + readFileSync('docs/react-three-fiber-license.txt', 'utf8');
        }
        if (!files.length && metadata.name === 'stackblur-canvas' && metadata.version === '2.7.0') {
          const source=readFileSync(join(root,'dist','stackblur-es.js'),'utf8');
          const notice=source.match(/@copyright \(c\) 2010 Mario Klingemann[\s\S]*?(?=\*\/)/)?.[0];
          if(notice)return metadata.name+' @ '+metadata.version+'\n'+notice.replace(/^\s*\* ?/gm,'');
        }
        if (!files.length) throw Error('License notice missing from bundled dependency: ' + metadata.name);
        return metadata.name + ' @ ' + metadata.version + '\n' +
          files.map(name => readFileSync(join(root, name), 'utf8')).join('\n');
      });
      this.emitFile({type:'asset',fileName:'licenses/dependencies.txt',source:notices.join('\n\n=================\n\n')});
    }
  };
}
