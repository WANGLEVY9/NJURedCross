// Keep the face, brass and enamel treatment consistent with the approved hall.
export const finish = `#version 300 es
precision highp float;
in vec3 n;
in vec3 viewPoint;
in float shade;
flat in float metallic;
flat in float rough;
flat in int printed;
in vec3 albedo;
uniform sampler2D paint;
out vec4 color;
const float PI=3.14159265;
vec3 highlight(vec3 N, vec3 L, vec3 V, vec3 C, vec3 spec, vec3 body, float a) {
 float nl=max(dot(N,L),0.);float nv=max(dot(N,V),.008);
 vec3 H=normalize(L+V);
 float nh=clamp(dot(N,H),0.,1.);
 float k=a*.54;
 float g=nl/(nl*(1.-k)+k)*nv/(nv*(1.-k)+k);
 float a2=a*a;
 float D=a2/(PI*pow(nh*nh*(a2-1.)+1.,2.)+.00001);
 vec3 F=spec+(1.-spec)*pow(1.-max(dot(V,H),0.),5.);
 return C*nl*(body/PI+D*g*F/max(4.*nv*nl,.012));
}
// Window and bounce cards, in camera space. One texture sheet holds the original face, bow and insignia.
vec3 env(vec3 r,float rough){
 float a=rough*rough;
 vec3 envColor=mix(vec3(.038,.043,.047),vec3(.58,.71,.88),smoothstep(-.14,.96,r.y));
 envColor*=mix(.4,1.,smoothstep(-.52,.33,r.z));
 envColor+=vec3(.36,.24,.11)*max(-r.y,0.);
 // Soft reflections of the high side window, velvet rail, and warmer rear edge.
 float key=1.-smoothstep(.08,.24+1.3*a,abs(r.x+.58));
 key*=smoothstep(-.2,.44,r.z)*smoothstep(-.77,-.32,r.y);
 float fill=1.-smoothstep(.022,.23+1.1*a,abs(r.x-.74));
 fill*=smoothstep(-.1,.52,r.z)*smoothstep(-.46,-.05,r.y);
 envColor+=vec3(3.85,3.36,2.73)*key+vec3(1.42,1.66,1.96)*fill;
 envColor+=vec3(3.7,2.66,1.25)*smoothstep(.47,.82,-r.x)*smoothstep(.13,.65,-r.z);
 envColor+=vec3(1.3,.91,.6)*smoothstep(.62,.91,r.x)*smoothstep(.13,.38,-r.z);
 envColor+=vec3(3.2,3.06,2.94)*(1.-smoothstep(.038,.19+a,abs(r.y-.81)))*max(0.,r.z);
 return envColor;
}
void main(){
 vec3 N=normalize(n);
 vec3 V=normalize(vec3(0.,0.,16.7)-viewPoint);
 if(dot(N,V)<0.) N=-N;
 vec3 m=printed==1?texture(paint,albedo.xy).rgb:albedo;
 float mt=metallic;
 if(mt<.11 && m.r>.54 && m.g>.27 && m.b<.42){
   m=mix(m,vec3(1.,.65,.20),.16);
   m.b+=.022;
 }
 vec3 spec=mix(vec3(.044),m.rgb,mt);
 vec3 body=m.rgb*(1.-mt);
 float a=rough;float nv=clamp(dot(N,V),0.,1.);
 vec3 f=spec+(1.-spec)*pow(1.-nv,5.);
 vec3 c=body*(vec3(.221,.209,.185)+.08*N.y)+env(reflect(-V,N),a)*f*.69;
 c+=highlight(N,normalize(vec3(-.65,.69,.61)),V,vec3(3.42,2.87,2.48),spec,body,a*.84);
 c+=highlight(N,normalize(vec3(.64,.71,-.62)),V,vec3(3.44,2.64,1.92),spec,body,a*.85);
 c+=highlight(N,normalize(vec3(-.56,.58,-.79)),V,vec3(1.95,2.35,2.76),spec,body,a*.84);
 c+=highlight(N,normalize(vec3(.48,.14,.79)),V,vec3(.81,.90,1.11),spec,body,a);
 c*=shade*(.71+.29*shade);
 c=mix(c,c*c/(c+.07),.60*mt);
 c=clamp((c*(2.04*c+.15))/(c*(2.04*c+.79)+.225),0.,1.);
 color=vec4(pow(c,vec3(.454545)),1.);
}
`;
