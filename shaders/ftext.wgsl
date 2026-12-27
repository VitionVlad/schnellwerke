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
@group(0) @binding(3) var texTexture : texture_2d_array<f32>;
@group(0) @binding(9) var imageSampler : sampler;
@group(0) @binding(4) var lightingTexture : texture_2d_array<f32>;
@group(0) @binding(5) var lightingDepthTexture : texture_depth_2d_array;
@group(0) @binding(6) var defferedTexture : texture_2d_array<f32>;
@group(0) @binding(7) var defferedDepthTexture : texture_depth_2d_array;
@group(0) @binding(8) var shadowTexture : texture_depth_2d_array;
@group(0) @binding(10) var attachmentSampler : sampler;

var<private> outColor : vec4f;
var<private> uv : vec2f;

fn frag_main()
{
    let _21 = mi.addinfo.z > 0.0f;
    var _28 : bool;
    if (_21)
    {
        _28 = (mi.addinfo.z < 10.0f);
    }
    else
    {
        _28 = _21;
    }
    if (_28)
    {
        outColor = vec4f(pow(vec3f(1.0f) - textureSample(texTexture, imageSampler, vec3f((uv.x / mi.addinfo.x) + ((1.0f / mi.addinfo.x) * mi.addinfo.y), -uv.y, 0.0f).xy, i32(round(vec3f((uv.x / mi.addinfo.x) + ((1.0f / mi.addinfo.x) * mi.addinfo.y), -uv.y, 0.0f).z))).xyz, vec3f(2.2000000476837158203125f)), 1.0f);
    }
    else
    {
        if (mi.addinfo.z > 10.0f)
        {
            outColor = vec4f(pow(textureSample(texTexture, imageSampler, vec3f((uv.x / mi.addinfo.x) + ((1.0f / mi.addinfo.x) * mi.addinfo.y), -uv.y, 0.0f).xy, i32(round(vec3f((uv.x / mi.addinfo.x) + ((1.0f / mi.addinfo.x) * mi.addinfo.y), -uv.y, 0.0f).z))).xyz, vec3f(2.2000000476837158203125f)) / vec3f(16.0f), 1.0f);
        }
        else
        {
            outColor = vec4f(pow(textureSample(texTexture, imageSampler, vec3f((uv.x / mi.addinfo.x) + ((1.0f / mi.addinfo.x) * mi.addinfo.y), -uv.y, 0.0f).xy, i32(round(vec3f((uv.x / mi.addinfo.x) + ((1.0f / mi.addinfo.x) * mi.addinfo.y), -uv.y, 0.0f).z))).xyz, vec3f(2.2000000476837158203125f)), 1.0f);
        }
    }
}

struct SPIRV_Cross_Input
{
    @location(0) uv : vec2f,
}

struct SPIRV_Cross_Output
{
    @location(0) outColor : vec4f,
}

@fragment
fn main(stage_input : SPIRV_Cross_Input) -> SPIRV_Cross_Output
{
    uv = stage_input.uv;
    frag_main();
    var stage_output : SPIRV_Cross_Output;
    stage_output.outColor = outColor;
    return stage_output;
}
