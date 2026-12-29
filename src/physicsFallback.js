export const NODES={B_FL:[-6,-4,0],B_FR:[6,-4,0],B_RL:[-6,4,0],B_RR:[6,4,0],M_FL:[-6,-4,4],M_FR:[6,-4,4],M_RL:[-6,4,4],M_RR:[6,4,4],T_FL:[-6,-4,8],T_FR:[6,-4,8],T_RL:[-6,4,8],T_RR:[6,4,8],T_FC:[0,-4,8],T_RC:[0,4,8],T_LC:[-6,0,8],T_RC_SIDE:[6,0,8],T_CENTER:[0,0,8]};
export const MEMBERS=[['STD_FL_1','B_FL','M_FL','standard'],['STD_FR_1','B_FR','M_FR','standard'],['STD_RL_1','B_RL','M_RL','standard'],['STD_RR_1','B_RR','M_RR','standard'],['STD_FL_2','M_FL','T_FL','standard'],['STD_FR_2','M_FR','T_FR','standard'],['STD_RL_2','M_RL','T_RL','standard'],['STD_RR_2','M_RR','T_RR','standard'],['LDG_MID_F','M_FL','M_FR','ledger'],['LDG_MID_R','M_RL','M_RR','ledger'],['LDG_MID_L','M_FL','M_RL','ledger'],['LDG_MID_RT','M_FR','M_RR','ledger'],['BRC_L_1','B_FL','M_RL','brace'],['BRC_L_2','M_FL','T_RL','brace'],['BRC_R_1','B_FR','M_RR','brace'],['BRC_R_2','M_FR','T_RR','brace'],['BRC_REAR_1','B_RL','M_RR','brace'],['BRC_REAR_2','M_RL','T_RR','brace'],['TRS_F_L','T_FL','T_FC','truss'],['TRS_F_R','T_FC','T_FR','truss'],['TRS_R_L','T_RL','T_RC','truss'],['TRS_R_R','T_RC','T_RR','truss'],['TRS_L_F','T_FL','T_LC','truss'],['TRS_L_R','T_LC','T_RL','truss'],['TRS_RT_F','T_FR','T_RC_SIDE','truss'],['TRS_RT_R','T_RC_SIDE','T_RR','truss'],['TRS_SPINE_X1','T_LC','T_CENTER','truss'],['TRS_SPINE_X2','T_CENTER','T_RC_SIDE','truss'],['TRS_SPINE_Y1','T_FC','T_CENTER','truss'],['TRS_SPINE_Y2','T_CENTER','T_RC','truss']];
const SUPPORTS=new Set(['B_FL','B_FR','B_RL','B_RR']);
export function solveClientFallback({windSpeed,windAngle,ledLoad,paLoad=6.5}){
  const rad=(windAngle*Math.PI)/180,qKpa=(0.5*1.225*windSpeed*windSpeed)/1000,totalWindKn=qKpa*48*1.3,lateralScale=totalWindKn*0.0022,vertScale=(ledLoad+paLoad)*0.0007;
  const nodes={};let maxDeflMm=0;
  for(const [id,pos] of Object.entries(NODES)){
    const hRatio=pos[2]/8,dx=Math.cos(rad)*lateralScale*hRatio,dy=Math.sin(rad)*lateralScale*hRatio,isCenter=id==='T_CENTER'||id==='T_RC'||id==='T_FC',dz=SUPPORTS.has(id)?0:-vertScale*(isCenter?1.8:0.7),dispMm=Math.sqrt(dx*dx+dy*dy+dz*dz)*1000;
    if(dispMm>maxDeflMm)maxDeflMm=dispMm;
    nodes[id]={pos,disp:[dx,dy,dz],disp_mm:Number(dispMm.toFixed(2)),is_support:SUPPORTS.has(id),rxn_fz_kn:SUPPORTS.has(id)?Number((12-totalWindKn*0.35).toFixed(2)):0};
  }
  let maxUtil=0;
  const members=MEMBERS.map(([id,i,j,role])=>{const base=role==='brace'?totalWindKn/18:role==='truss'?(ledLoad+paLoad)/28:0.25,util=Math.min(1.4,Number((base+totalWindKn*0.02).toFixed(3)));if(util>maxUtil)maxUtil=util;return{id,i,j,role,axial_kn:Number((util*35).toFixed(2)),utilization:util};});
  const minBallastMargin=Math.max(-5,Number((15-totalWindKn*0.42).toFixed(2)));
  let status='NOMINAL';if(windSpeed>=20||maxUtil>=0.85||minBallastMargin<=0)status='CRITICAL_EVACUATE';else if(windSpeed>=15||maxUtil>=0.65||minBallastMargin<=4)status='WARNING_DROP_SCRIMS';
  return{status,telemetry:{wind_speed_ms:Number(windSpeed.toFixed(2)),wind_angle_deg:Number(windAngle.toFixed(1)),pa_load_kn:paLoad,led_wall_kn:ledLoad},summary:{max_deflection_mm:Number(maxDeflMm.toFixed(2)),max_utilization:Number(maxUtil.toFixed(3)),total_wind_kn:Number(totalWindKn.toFixed(2)),min_ballast_margin_kn:minBallastMargin},nodes,members,mvr:{source_file:'client_default.mvr',fixture_count:6,fixtures:[]}};
}
