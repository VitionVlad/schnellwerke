struct MeshInput
{
    resolutions : vec4f,
    lightinfo : vec4f,
    t : mat4x4f,
    r : mat4x4f,
    s : mat4x4f,
    addinfo : vec4f,
    rtinfo : vec4f,
}

struct DefferedMatricesInput
{
    defferedView : mat4x4f,
}

@group(0) @binding(1) var<uniform> mi : MeshInput;
@group(0) @binding(0) var<uniform> dmi : DefferedMatricesInput;

var<private> fuv : vec2f;
var<private> uv : vec2f;
var<private> fpos : vec4f;
var<private> pos : vec3f;
var<private> ftg : vec3f;
var<private> tg : vec3f;
var<private> fctg : vec3f;
var<private> ctg : vec3f;
var<private> fnormal : vec3f;
var<private> normal : vec3f;
var<private> gl_Position : vec4f;

fn vert_main()
{
    fuv = uv;
    fpos = ((mi.t * mi.r) * mi.s) * vec4f(pos.x, pos.y, pos.z, 1.0f);
    ftg = tg;
    fctg = ctg;
    fnormal = (mi.r * vec4f(normal, 1.0f)).xyz;
    gl_Position = dmi.defferedView * fpos;
    gl_Position.z = 2.0f * gl_Position.z - gl_Position.w;
}

struct SPIRV_Cross_Input
{
    @location(0) pos : vec3f,
    @location(1) uv : vec2f,
    @location(2) normal : vec3f,
    @location(3) tg : vec3f,
    @location(4) ctg : vec3f,
}

struct SPIRV_Cross_Output
{
    @location(0) fuv : vec2f,
    @location(1) fpos : vec4f,
    @location(2) ftg : vec3f,
    @location(3) fctg : vec3f,
    @location(4) fnormal : vec3f,
    @builtin(position) gl_Position : vec4f,
}

@vertex
fn main(stage_input : SPIRV_Cross_Input) -> SPIRV_Cross_Output
{
    pos = stage_input.pos;
    uv = stage_input.uv;
    normal = stage_input.normal;
    tg = stage_input.tg;
    ctg = stage_input.ctg;
    vert_main();
    var stage_output : SPIRV_Cross_Output;
    stage_output.fuv = fuv;
    stage_output.fpos = fpos;
    stage_output.ftg = ftg;
    stage_output.fctg = fctg;
    stage_output.fnormal = fnormal;
    stage_output.gl_Position = gl_Position;
    return stage_output;
}
