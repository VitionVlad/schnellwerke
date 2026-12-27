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

struct ShadowMatricesInput
{
    shadowViews : array<mat4x4f, 100>,
    lightpos : array<vec4f, 100>,
    lightcol : array<vec4f, 100>,
}

struct DefferedMatricesInput
{
    defferedMVP : array<mat4x4f, 10>,
    defferedMVPInverse : array<mat4x4f, 10>,
    deffpos : array<vec4f, 10>,
    deffrot : array<vec4f, 10>,
}

@group(0) @binding(0) var<uniform> mi : MeshInput;
@group(0) @binding(1) var<uniform> smi : ShadowMatricesInput;
@group(0) @binding(2) var<uniform> dmi : DefferedMatricesInput;

var<private> fuv : vec2f;
var<private> uv : vec2f;
var<private> pos : vec3f;
var<private> opos : vec3f;
var<private> gl_Position : vec4f;
var<private> normal : vec3f;
var<private> tg : vec3f;
var<private> ctg : vec3f;

fn vert_main()
{
    fuv = vec2f(uv.x, 1.0f - uv.y);
    let fpos = ((mi.t * mi.r) * mi.s) * vec4f(pos, 1.0f);
    opos = fpos.xyz;
    gl_Position = vec4f(((fpos.x / mi.resolutions.x) * 2.0f) - 1.0f, ((fpos.y / mi.resolutions.y) * 2.0f) - 1.0f, fpos.z, fpos.w);
    gl_Position.y = -gl_Position.y;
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
    @location(1) opos : vec3f,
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
    stage_output.opos = opos;
    stage_output.gl_Position = gl_Position;
    return stage_output;
}
