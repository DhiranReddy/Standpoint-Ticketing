/** An original looping scene for the cinema screen: a lit train crossing a viaduct in the monsoon. */
export const filmVertex = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;

export const filmFragment = `
varying vec2 vUv; uniform float t;
float h1(float n){ return fract(sin(n)*43758.5453); }
float n1(float x){ float i=floor(x), f=fract(x); return mix(h1(i),h1(i+1.),f*f*(3.-2.*f)); }
float ridge(float x){ return n1(x)*.6+n1(x*2.3+4.)*.28+n1(x*6.1+9.)*.12; }
void main(){
  vec2 p=vec2(vUv.x*2.39, vUv.y);
  vec3 c=mix(vec3(.98,.67,.42), vec3(.16,.33,.45), smoothstep(.28,.95,p.y));
  float sun=length(p-vec2(1.72,.6));
  c=mix(vec3(1.,.9,.68), c, smoothstep(.075,.085,sun));
  c+=vec3(.35,.18,.06)*exp(-sun*3.2);
  for(int i=0;i<4;i++){
    float f=float(i);
    float y=.62-f*.115+ridge(p.x*(1.1+f*.5)+f*7.3+t*.006*(f+1.))*.2;
    vec3 hill=mix(vec3(.55,.5,.47), vec3(.05,.13,.14), (f+1.)/4.);
    c=mix(c, hill+vec3(.12,.09,.06)*smoothstep(.12,0.,y-p.y)*(1.-f*.25), smoothstep(.003,-.003,p.y-y)*.97);
  }
  float deck=.3;
  float cell=fract(p.x*4.)-.5;
  float arch=length(vec2(cell*.25, max(p.y-.2,0.)));
  float stone=step(p.y,deck)*step(.085,arch);
  c=mix(c, vec3(.035,.055,.065), stone);
  float head=mod(t*.16,4.6)-.3, back=head-p.x;
  float car=fract(back/.31);
  float body=step(deck,p.y)*step(p.y,deck+.062)*step(0.,back)*step(back,1.86)*step(.035,car);
  c=mix(c, vec3(.09,.1,.13), body);
  float win=step(deck+.024,p.y)*step(p.y,deck+.046)*step(.12,car)*step(car,.93)*step(.3,fract(car*9.));
  c=mix(c, vec3(1.,.82,.45), win*body);
  c+=vec3(1.,.75,.4)*.35*exp(-length((p-vec2(head+.03,deck+.02))*vec2(1.,2.))*16.);
  vec2 r=vec2(p.x*70.+p.y*9., p.y*3.+t*2.6);
  float drop=step(.965,h1(floor(r.x)+floor(r.y)*17.))*smoothstep(.5,0.,abs(fract(r.x)-.5));
  c+=drop*.09;
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`;
