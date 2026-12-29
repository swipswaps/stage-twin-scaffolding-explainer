from pathlib import Path
from typing import Any, Dict, List
import zipfile, xml.etree.ElementTree as ET

def generate_sample_mvr(output_path: Path) -> Path:
    """Writer order per python-mvr docs: serialize_scene BEFORE serialize_user_data."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    import pymvr
    mvr_writer = pymvr.GeneralSceneDescriptionWriter()
    scene_obj = pymvr.Scene()
    layers = pymvr.Layers(); scene_obj.layers = layers
    layer = pymvr.Layer(name="Layher_Main_Stage_Grid"); layers.append(layer)
    child_list = pymvr.ChildList(); layer.child_list = child_list
    for name, x, y, z in [
        ("FOH_LineArray_L",-6,-4,8),("FOH_LineArray_R",6,-4,8),
        ("Downstage_Spot_L",-3,-4,8),("Downstage_Spot_R",3,-4,8),
        ("Upstage_LED_Wall_L",-3,4,8),("Upstage_LED_Wall_R",3,4,8)]:
        child_list.fixtures.append(pymvr.Fixture(name=name, matrix=pymvr.Matrix([[1,0,0,0],[0,1,0,0],[0,0,1,0],[x,y,z,1]])))
    # FIX: serialize_scene first, then serialize_user_data
    mvr_writer.serialize_scene(scene_obj)
    mvr_writer.serialize_user_data(pymvr.UserData())
    mvr_writer.write_mvr(output_path)
    parsed = parse_mvr_stage(output_path)
    if parsed["fixture_count"] == 0:
        raise ValueError("Generated MVR parsed with zero fixtures")
    return output_path

def parse_mvr_stage(mvr_path: Path) -> Dict[str, Any]:
    fixtures: List[Dict[str, Any]] = []; truss_count = 0
    try:
        import pymvr
        mvr = pymvr.GeneralSceneDescription(str(mvr_path))
        if mvr.scene and mvr.scene.layers:
            for layer in mvr.scene.layers:
                clist = getattr(layer, "child_list", None)
                if not clist: continue
                for fix in getattr(clist, "fixtures", []) or []:
                    pos = [0.0, 0.0, 8.0]
                    if getattr(fix, "matrix", None) and getattr(fix.matrix, "matrix", None):
                        m = fix.matrix.matrix
                        pos = [float(m[3][0]), float(m[3][1]), float(m[3][2])]
                    fixtures.append({"name": getattr(fix,"name","Fixture"),"layer":getattr(layer,"name","Default"),"position":pos})
                truss_count += len(getattr(clist, "trusses", []) or [])
    except Exception:
        with zipfile.ZipFile(str(mvr_path), "r") as zf:
            root = ET.fromstring(zf.read("GeneralSceneDescription.xml"))
            for fix in root.findall(".//Fixture"):
                fixtures.append({"name":fix.attrib.get("name","Fixture"),"layer":"XML_Fallback","position":[0.0,0.0,8.0]})
    return {"source_file": mvr_path.name, "fixture_count": len(fixtures), "truss_count": truss_count, "fixtures": fixtures}
