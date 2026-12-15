export const brand={plum:'#2A0E2E',rose:'#FF4D7D',violet:'#8B5CF6',coral:'#FF7A59',cream:'#FFF7F0',tagline:'Love, inclusively.'} as const;
export type AuthProvider='apple'|'google'|'microsoft'|'phone'|'email';
export interface DemoProfile{id:string;name:string;age:number;city:string;bio:string;demo:true;gradient:[string,string]}
export const demoProfiles:DemoProfile[]=[
 {id:'demo-1',name:'Demo · Maya',age:29,city:'London',bio:'Demo profile for preview only. Not a real person.',demo:true,gradient:['#FF4D7D','#8B5CF6']},
 {id:'demo-2',name:'Demo · Alex',age:31,city:'Manchester',bio:'Demo profile for preview only. Not a real person.',demo:true,gradient:['#FF7A59','#FF4D7D']},
 {id:'demo-3',name:'Demo · Noor',age:27,city:'London',bio:'Demo profile for preview only. Not a real person.',demo:true,gradient:['#8B5CF6','#2A0E2E']}];
export const plans=[{id:'free',price:0,likesPerDay:30,conversationsPerDay:10},{id:'plus',price:9.99},{id:'gold',price:19.99},{id:'platinum',price:29.99}] as const;

export * from './i18n';
