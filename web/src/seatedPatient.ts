import * as T from 'three';

export function makeSeatedPatient() {
  const figure = new T.Group();
  const torso = new T.Group();
  const face = new T.Group();
  figure.add(torso, face);
  torso.position.y = .79;
  face.position.set(0, 1.48, .035);

  const skin = new T.MeshStandardMaterial({ color: 0xb98266, roughness: .73 });
  const hair = new T.MeshStandardMaterial({ color: 0x2d231e, roughness: .88 });
  const shirt = new T.MeshStandardMaterial({ color: 0x244a48, roughness: .91 });
  const denim = new T.MeshStandardMaterial({ color: 0x283746, roughness: .96 });
  const eyes: T.Group[] = [];
  const leather = new T.MeshStandardMaterial({ color: 0x322f2d, roughness: .65 });
  const material = (color: number) => new T.MeshStandardMaterial({color, roughness:.82});
  const pale = material(0xeaded3), iris = material(0x433329), lip = material(0x815146);
  const sphere = new T.SphereGeometry(1, 24, 16);
  function oval(parent:T.Group, x:number,y:number,z:number, w:number,h:number,d:number, mat:T.Material) {
    const mesh = new T.Mesh(sphere, mat);
    mesh.position.set(x,y,z); mesh.scale.set(w,h,d); mesh.castShadow=true; mesh.receiveShadow=true;
    parent.add(mesh); return mesh;
  }
  function limb(parent:T.Group, from:number[], to:number[], width:number, mat:T.Material) {
    const start=new T.Vector3(...from), end=new T.Vector3(...to);
    const segment=oval(parent,0,0,0,width,start.distanceTo(end)/2+width*.68,width,mat);
    segment.position.copy(start).lerp(end,.5);
    segment.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),end.sub(start).normalize());
  }
  oval(torso,0,.303,0,.239,.329,.153,shirt);
  oval(torso,0,.55,.022,.063,.105,.068,skin);
  oval(torso,0,.521,.053,.09,.039,.077,material(0x183e3c));
  oval(figure,0,.643,.055,.213,.132,.177,denim);

  // Sculpt the cheeks, chin and nose into one continuous head surface.
  const headGeometry = new T.SphereGeometry(1, 64, 48);
  const vertices = headGeometry.getAttribute('position');
  const bell = (value: number, center: number, spread: number) =>
    Math.exp(-((value - center) ** 2) / spread ** 2);
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i);
    const jaw = 1 - .24 * bell(y, -.74, .37);
    const front = Math.max(0, z) ** 4;
    const nose = .027 * front * bell(x, 0, .145) * bell(y, -.13, .25);
    const chin = .013 * front * bell(x, 0, .65) * bell(y, -.69, .23);
    const sockets = .009 * front * bell(Math.abs(x), .43, .21) * bell(y, .16, .16);
    vertices.setXYZ(i, x * .112 * jaw, y * .146, z * .105 + nose + chin - sockets);
  }
  headGeometry.computeVertexNormals();
  const skull = new T.Mesh(headGeometry, skin);
  skull.castShadow = true;
  face.add(skull);
  oval(face,0,-.064,.105,.034,.004,.008,lip);
  oval(face,0,-.073,.102,.027,.005,.006,material(0x9b6355));
  const shadowSkin = material(0x945e4a);
  const seam = material(0x32635c);
  oval(torso,0,.269,.15,.014,.195,.008,seam);
  for (let i = 0; i < 4; i++) oval(torso,0,.14+i*.078,.16,.009,.009,.006,material(0x163634));
  oval(torso,-.107,.316,.148,.058,.045,.01,seam);
  oval(face,0,.083,-.027,.113,.079,.099,hair).rotation.z=.10;
  for (const side of [-1,1]) {
    oval(face,side*.107,-.009,-.012,.017,.032,.018,skin);
    oval(face,side*.093,.052,-.037,.024,.061,.074,hair);
    oval(face,side*.116,-.008,-.003,.008,.019,.009,shadowSkin);
    oval(face,side*.011,-.040,.114,.006,.003,.005,shadowSkin);
    const eye = new T.Group();
    eye.position.set(side*.045,.023,.091);
    face.add(eye);
    eyes.push(eye);
    oval(eye,0,0,0,.019,.006,.012,pale);
    oval(eye,0,0,.010,.007,.006,.004,iris);
    oval(eye,-.002,.001,.013,.003,.003,.002,pale);
    oval(face,side*.045,.030,.090,.019,.003,.011,shadowSkin);
    oval(face,side*.046,.043,.093,.022,.004,.008,hair).rotation.z=side*.14;
    limb(torso,[side*.226,.421,.006],[side*.275,.218,.028],.07,shirt);
    limb(torso,[side*.275,.22,.029],[side*.248,.08,.115],.05,skin);
    limb(torso,[side*.248,.08,.115],[side*.149,-.048,.31],.046,skin);
    oval(torso,side*.145,-.057,.327,.042,.025,.067,skin);
    limb(figure,[side*.124,.688,.054],[side*.163,.53,.407],.107,denim);
    limb(figure,[side*.163,.533,.407],[side*.164,.126,.487],.08,denim);
    oval(figure,side*.164,.083,.549,.088,.066,.145,leather);
    oval(figure,side*.164,.041,.549,.09,.021,.148,pale);
  }
  return { figure, torso, face, eyes };
}
