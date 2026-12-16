import * as T from 'three';

export function makeSeatedPatient() {
  const figure = new T.Group();
  const torso = new T.Group();
  const face = new T.Group();
  figure.add(torso, face);
  torso.position.y = .79;
  face.position.set(0, 1.57, .035);

  const skin = new T.MeshStandardMaterial({ color: 0xb98266, roughness: .73 });
  const hair = new T.MeshStandardMaterial({ color: 0x2d231e, roughness: .88 });
  const shirt = new T.MeshStandardMaterial({ color: 0x244a48, roughness: .91 });
  const denim = new T.MeshStandardMaterial({ color: 0x283746, roughness: .96 });
  const leather = new T.MeshStandardMaterial({ color: 0x322f2d, roughness: .65 });
  const material = (color: number) => new T.MeshStandardMaterial({color, roughness:.82});
  const pale = material(0xeaded3), iris = material(0x433329), lip = material(0x815146);
  function oval(parent:T.Group, x:number,y:number,z:number, w:number,h:number,d:number, mat:T.Material) {
    const mesh = new T.Mesh(new T.SphereGeometry(1, 24, 16), mat);
    mesh.position.set(x,y,z); mesh.scale.set(w,h,d); mesh.castShadow=true; mesh.receiveShadow=true;
    parent.add(mesh); return mesh;
  }
  function limb(parent:T.Group, from:number[], to:number[], width:number, mat:T.Material) {
    const start=new T.Vector3(...from), end=new T.Vector3(...to);
    const segment=oval(parent,0,0,0,width,start.distanceTo(end)/2+width*.68,width,mat);
    segment.position.copy(start).lerp(end,.5);
    segment.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),end.sub(start).normalize());
  }
  oval(torso,0,.25,0,.232,.306,.151,shirt);
  oval(torso,0,.44,.018,.262,.147,.141,shirt);
  oval(torso,0,.60,.022,.073,.127,.069,skin);
  oval(torso,0,.548,.059,.092,.04,.082,material(0x183e3c));
  oval(figure,0,.673,.055,.232,.155,.185,denim);
  oval(face,0,.045,0,.139,.184,.132,skin);
  oval(face,0,-.059,.031,.107,.103,.099,skin);
  oval(face,0,-.008,.126,.026,.063,.026,skin).rotation.x=-.12;
  oval(face,0,-.073,.126,.045,.009,.016,lip);
  oval(face,0,.143,-.026,.143,.099,.131,hair).rotation.z=.13;
  for (const side of [-1,1]) {
    oval(face,side*.133,.013,-.002,.023,.043,.025,skin);
    oval(face,side*.119,.102,-.036,.026,.078,.097,hair);
    oval(face,side*.055,.026,.118,.029,.012,.014,pale);
    oval(face,side*.055,.026,.13,.012,.011,.005,iris);
    oval(face,side*.056,.054,.118,.034,.006,.009,hair).rotation.z=side*.14;
    limb(torso,[side*.226,.421,.006],[side*.275,.218,.028],.07,shirt);
    limb(torso,[side*.275,.22,.029],[side*.248,.08,.115],.05,skin);
    limb(torso,[side*.248,.08,.115],[side*.149,-.048,.31],.046,skin);
    oval(torso,side*.145,-.057,.327,.042,.025,.067,skin);
    limb(figure,[side*.124,.688,.054],[side*.163,.53,.407],.107,denim);
    limb(figure,[side*.163,.533,.407],[side*.164,.126,.487],.08,denim);
    oval(figure,side*.164,.083,.549,.088,.066,.145,leather);
    oval(figure,side*.164,.041,.549,.09,.021,.148,pale);
  }
  return { figure, torso, face };
}
