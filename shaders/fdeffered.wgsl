diagnostic(off, derivative_uniformity);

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
    defferedViews : mat4x4f,
}

@group(0) @binding(1) var<uniform> mi : MeshInput;
@group(0) @binding(0) var<uniform> dmi : DefferedMatricesInput;
@group(0) @binding(2) var tex : texture_2d_array<f32>;
@group(0) @binding(3) var imageSampler : sampler;

var<private> uv : vec2f;
var<private> outColor : vec4f;
var<private> outMaterial : vec4f;
var<private> fnormal : vec3f;
var<private> ftg : vec3f;
var<private> outNormal : vec4f;
var<private> pos : vec4f;
var<private> fctg : vec3f;

fn frag_main()
{
    let luv = vec2f(uv.x + ((1.0f / mi.rtinfo.w) * mi.rtinfo.z), uv.y);
    outColor = vec4f(textureSample(tex, imageSampler, vec3f(luv, 0.0f).xy, i32(round(vec3f(luv, 0.0f).z))).xyz, 1.0f);
    outMaterial.x = textureSample(tex, imageSampler, vec3f(luv, 1.0f).xy, i32(round(vec3f(luv, 1.0f).z))).x;
    outMaterial.y = textureSample(tex, imageSampler, vec3f(luv, 1.0f).xy, i32(round(vec3f(luv, 1.0f).z))).y;
    outMaterial.z = mi.rtinfo.x;
    outMaterial.w = mi.rtinfo.y;
    let N = normalize(fnormal);
    var T = normalize(ftg);
    T = normalize(T - (N * dot(N, T)));
    let B = cross(N, T);
    outNormal = vec4f(fnormal, 1.0f);
}

struct SPIRV_Cross_Input
{
    @location(0) uv : vec2f,
    @location(1) pos : vec4f,
    @location(2) ftg : vec3f,
    @location(3) fctg : vec3f,
    @location(4) fnormal : vec3f,
}

struct SPIRV_Cross_Output
{
    @location(0) outColor : vec4f,
    @location(1) outMaterial : vec4f,
    @location(2) outNormal : vec4f,
}

@fragment
fn main(stage_input : SPIRV_Cross_Input) -> SPIRV_Cross_Output
{
    uv = stage_input.uv;
    pos = stage_input.pos;
    ftg = stage_input.ftg;
    fctg = stage_input.fctg;
    fnormal = stage_input.fnormal;
    frag_main();
    var stage_output : SPIRV_Cross_Output;
    stage_output.outColor = outColor;
    stage_output.outMaterial = outMaterial;
    stage_output.outNormal = outNormal;
    return stage_output;
}
