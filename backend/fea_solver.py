import math
from typing import Any, Dict, List, Tuple
from Pynite import FEModel3D

E_ALU_KPA=70_000_000.0; G_ALU_KPA=26_300_000.0; NU_ALU=0.33; RHO_ALU=26.5
AREA_M2=4.53e-4; IY_M4=1.16e-7; IZ_M4=1.16e-7; J_M4=2.32e-7
MAX_AXIAL_KN=35.0; BALLAST_PER_TOWER_KN=15.0

NODES: Dict[str,Tuple[float,float,float]]={
    "B_FL":(-6,-4,0),"B_FR":(6,-4,0),"B_RL":(-6,4,0),"B_RR":(6,4,0),
    "M_FL":(-6,-4,4),"M_FR":(6,-4,4),"M_RL":(-6,4,4),"M_RR":(6,4,4),
    "T_FL":(-6,-4,8),"T_FR":(6,-4,8),"T_RL":(-6,4,8),"T_RR":(6,4,8),
    "T_FC":(0,-4,8),"T_RC":(0,4,8),"T_LC":(-6,0,8),"T_RC_SIDE":(6,0,8),"T_CENTER":(0,0,8),
}
MEMBERS: List[Tuple[str,str,str,str]]=[
    ("STD_FL_1","B_FL","M_FL","standard"),("STD_FR_1","B_FR","M_FR","standard"),
    ("STD_RL_1","B_RL","M_RL","standard"),("STD_RR_1","B_RR","M_RR","standard"),
    ("STD_FL_2","M_FL","T_FL","standard"),("STD_FR_2","M_FR","T_FR","standard"),
    ("STD_RL_2","M_RL","T_RL","standard"),("STD_RR_2","M_RR","T_RR","standard"),
    ("LDG_MID_F","M_FL","M_FR","ledger"),("LDG_MID_R","M_RL","M_RR","ledger"),
    ("LDG_MID_L","M_FL","M_RL","ledger"),("LDG_MID_RT","M_FR","M_RR","ledger"),
    ("BRC_L_1","B_FL","M_RL","brace"),("BRC_L_2","M_FL","T_RL","brace"),
    ("BRC_R_1","B_FR","M_RR","brace"),("BRC_R_2","M_FR","T_RR","brace"),
    ("BRC_REAR_1","B_RL","M_RR","brace"),("BRC_REAR_2","M_RL","T_RR","brace"),
    ("TRS_F_L","T_FL","T_FC","truss"),("TRS_F_R","T_FC","T_FR","truss"),
    ("TRS_R_L","T_RL","T_RC","truss"),("TRS_R_R","T_RC","T_RR","truss"),
    ("TRS_L_F","T_FL","T_LC","truss"),("TRS_L_R","T_LC","T_RL","truss"),
    ("TRS_RT_F","T_FR","T_RC_SIDE","truss"),("TRS_RT_R","T_RC_SIDE","T_RR","truss"),
    ("TRS_SPINE_X1","T_LC","T_CENTER","truss"),("TRS_SPINE_X2","T_CENTER","T_RC_SIDE","truss"),
    ("TRS_SPINE_Y1","T_FC","T_CENTER","truss"),("TRS_SPINE_Y2","T_CENTER","T_RC","truss"),
]
SUPPORTS=["B_FL","B_FR","B_RL","B_RR"]

def solve_stage_twin(wind_speed_ms=8.0, wind_angle_deg=0.0, pa_load_kn=6.5, led_wall_kn=12.0, center_rig_kn=8.5) -> Dict[str,Any]:
    model=FEModel3D()
    model.add_material("ScaffoldAlu",E_ALU_KPA,G_ALU_KPA,NU_ALU,RHO_ALU)
    model.add_section("Tube48x3",AREA_M2,IY_M4,IZ_M4,J_M4)
    for name,(x,y,z) in NODES.items(): model.add_node(name,x,y,z)
    for m_name,ni,nj,role in MEMBERS:
        model.add_member(m_name,ni,nj,"ScaffoldAlu","Tube48x3")
        if role in ("brace","truss"):
            # Pin-ended: release Ry,Rz at both ends.
            # Signature: def_releases(name,Dxi,Dyi,Dzi,Rxi,Ryi,Rzi,Dxj,Dyj,Dzj,Rxj,Ryj,Rzj)
            model.def_releases(m_name,False,False,False,False,True,True,False,False,False,False,True,True)
    for s in SUPPORTS: model.def_support(s,support_DX=True,support_DY=True,support_DZ=True)
    model.add_node_load("T_FL","FZ",-pa_load_kn,case="D")
    model.add_node_load("T_FR","FZ",-pa_load_kn,case="D")
    model.add_node_load("T_RC","FZ",-led_wall_kn,case="D")
    model.add_node_load("T_FC","FZ",-center_rig_kn*0.6,case="D")
    model.add_node_load("T_CENTER","FZ",-center_rig_kn,case="D")
    model.add_member_self_weight("FZ",-1.0,case="D")
    q_kpa=0.5*1.225*(wind_speed_ms**2)/1000.0
    total_wind_kn=q_kpa*48.0*1.3
    rad=math.radians(wind_angle_deg)
    fx_node=(total_wind_kn*math.cos(rad))/4.0; fy_node=(total_wind_kn*math.sin(rad))/4.0
    for w in ["T_FL","T_FR","T_RL","T_RR"]:
        model.add_node_load(w,"FX",fx_node,case="W"); model.add_node_load(w,"FY",fy_node,case="W")
    combo="1.2D+1.0W"; model.add_load_combo(combo,{"D":1.2,"W":1.0})
    model.analyze_linear(check_stability=False)
    node_states={}; max_deflection_mm=0.0; min_ballast_margin_kn=BALLAST_PER_TOWER_KN
    for name,(x,y,z) in NODES.items():
        n_obj=model.nodes[name]
        dx,dy,dz=float(n_obj.DX[combo]),float(n_obj.DY[combo]),float(n_obj.DZ[combo])
        disp_mm=math.sqrt(dx*dx+dy*dy+dz*dz)*1000.0
        max_deflection_mm=max(max_deflection_mm,disp_mm)
        rxn_fz=float(n_obj.RxnFZ[combo]) if name in SUPPORTS else 0.0
        if name in SUPPORTS:
            min_ballast_margin_kn=min(min_ballast_margin_kn,BALLAST_PER_TOWER_KN-max(0.0,-rxn_fz))
        node_states[name]={"pos":[x,y,z],"disp":[dx,dy,dz],"disp_mm":round(disp_mm,2),"is_support":name in SUPPORTS,"rxn_fz_kn":round(rxn_fz,2)}
    member_states=[]; max_utilization=0.0
    for m_name,ni,nj,role in MEMBERS:
        m_obj=model.members[m_name]
        axial_max=max(abs(float(m_obj.max_axial(combo))),abs(float(m_obj.min_axial(combo))))
        util=round(axial_max/MAX_AXIAL_KN,3)
        max_utilization=max(max_utilization,util)
        member_states.append({"id":m_name,"i":ni,"j":nj,"role":role,"axial_kn":round(axial_max,2),"utilization":util})
    status="NOMINAL"
    if wind_speed_ms>=20.0 or max_utilization>=0.85 or min_ballast_margin_kn<=0.0: status="CRITICAL_EVACUATE"
    elif wind_speed_ms>=15.0 or max_utilization>=0.65 or min_ballast_margin_kn<=4.0: status="WARNING_DROP_SCRIMS"
    return {"status":status,"telemetry":{"wind_speed_ms":round(wind_speed_ms,2),"wind_angle_deg":round(wind_angle_deg,1),"pa_load_kn":round(pa_load_kn,2),"led_wall_kn":round(led_wall_kn,2),"center_rig_kn":round(center_rig_kn,2)},"summary":{"max_deflection_mm":round(max_deflection_mm,2),"max_utilization":round(max_utilization,3),"total_wind_kn":round(total_wind_kn,2),"min_ballast_margin_kn":round(min_ballast_margin_kn,2)},"nodes":node_states,"members":member_states}
